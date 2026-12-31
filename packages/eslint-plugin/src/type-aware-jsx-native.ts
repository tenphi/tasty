import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type * as Ast from 'typescript-7/ast';
import type * as Fs from 'typescript-7/fs';
import type * as Sync from 'typescript-7/sync';
import { TASTY_MODULES } from './constants.js';
import { changedFiles, version } from './file-stamps.js';
import type { FileStamps } from './file-stamps.js';
import type { Backend, Compiler, Guards } from './type-aware-jsx.js';

/** TypeScript 7.1+ entry points, loaded from the project's install. */
export interface NativeModules {
  sync: typeof Sync;
  ast: typeof Ast;
  fs: typeof Fs;
}

/** `versions` holds each source and config file of `base`. */
interface NativeProject extends FileStamps {
  /** The project as it is on disk. */
  base: Sync.Snapshot;
  /** Files `base` leaves out, by the version that was checked. */
  excluded: Map<string, string>;
  resolver?: Sync.ModuleResolver;
  /** `base` with an unsaved editor buffer in place of its file. */
  buffer?: { filename: string; text: string; snapshot: Sync.Snapshot };
}

/**
 * The compiler runs in a separate process and keeps each project's program
 * there. A snapshot is immutable: a file change, or an unsaved buffer, makes a
 * new snapshot that reuses the unchanged parts of the last one.
 */
export function nativeBackend({ sync, ast, fs }: NativeModules): Backend {
  let api: Sync.API | undefined;
  const projects = new Map<string, NativeProject>();
  const T = {
    ...ast,
    isParameter: ast.isParameterDeclaration,
    isPropertySignature: ast.isPropertySignatureDeclaration,
    forEachChild: (node: Ast.Node, visit: (node: Ast.Node) => void) =>
      node.forEachChild(visit),
    SymbolFlags: sync.SymbolFlags,
    TypeFlags: sync.TypeFlags,
  } as unknown as Guards;

  function start(): Sync.API {
    try {
      return new sync.API();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOMEM') throw error;
      throw new Error(
        'tasty: typeAwareJSX could not start the TypeScript 7 compiler process (spawn ENOMEM). Under Oxlint, use Oxlint 1.98 or later: earlier versions reserve about 6 GB of memory per thread while linting, more than Linux lets a new process start with.',
        { cause: error },
      );
    }
  }

  function configured(snapshot: Sync.Snapshot, configPath: string) {
    return snapshot.getConfiguredProject(configPath);
  }

  function dispose(project: NativeProject): void {
    project.buffer?.snapshot.dispose();
    project.resolver?.dispose();
    project.base.dispose();
  }

  function track(base: Sync.Snapshot, configPath: string): NativeProject {
    const project = configured(base, configPath);
    const errors = project?.parsedCommandLine.errors ?? [];
    if (!project || errors.length) {
      base.dispose();
      throw new Error(
        project
          ? `tasty: invalid typeAwareJSX project ${configPath}: ${errors
              .map((error) => sync.flattenDiagnosticMessage(error, '\n'))
              .join('\n')}`
          : `tasty: typeAwareJSX could not load the project ${configPath}.`,
      );
    }
    const { program } = project;
    return {
      base,
      versions: new Map(
        [...program.getSourceFileNames(), ...program.getConfigFileNames()].map(
          (file) => [file, version(file)],
        ),
      ),
      checkedAt: Date.now(),
      excluded: new Map(),
    };
  }

  function update(
    project: NativeProject,
    configPath: string,
    fileNotifications: {
      changed?: string[];
      created?: string[];
      deleted?: string[];
    },
  ): NativeProject {
    const base = project.base.update({
      fileNotifications,
      ensurePrograms: true,
    });
    dispose(project);
    return track(base, configPath);
  }

  /** The current state of the project on disk, with new files discovered. */
  function load(configPath: string, filename: string): NativeProject {
    let project = projects.get(configPath);
    // Re-added once it is current, so a failed load opens it again next time.
    projects.delete(configPath);
    if (!project) {
      api ??= start();
      project = track(
        api.createSnapshot({ openProjects: [configPath] }),
        configPath,
      );
    } else {
      const changed = changedFiles(project, filename);
      if (changed.length)
        project = update(project, configPath, {
          changed: changed.filter((file) => existsSync(file)),
          deleted: changed.filter((file) => !existsSync(file)),
        });
    }
    const stamp = version(filename);
    if (
      !configured(project.base, configPath)!.program.getSourceFile(filename) &&
      project.excluded.get(filename) !== stamp
    ) {
      // A file created since the snapshot joins it only once announced.
      if (stamp !== 'missing')
        project = update(project, configPath, { created: [filename] });
      if (
        !configured(project.base, configPath)!.program.getSourceFile(filename)
      )
        project.excluded.set(filename, stamp);
    }
    // Bound retained compiler graphs in long-lived editor processes.
    projects.set(configPath, project);
    if (projects.size > 3) {
      const [oldest, evicted] = projects.entries().next().value!;
      projects.delete(oldest);
      dispose(evicted);
    }
    return project;
  }

  function compiler(
    project: NativeProject,
    snapshot: Sync.Snapshot,
    configPath: string,
    filename: string,
  ): Compiler {
    const { checker, parsedCommandLine, program } = configured(
      snapshot,
      configPath,
    )!;
    const adapted = {
      T,
      checker,
      source: program.getSourceFile(filename),
      tastyModule() {
        project.resolver ??= api!.createModuleResolver(
          parsedCommandLine.options,
        );
        for (const name of TASTY_MODULES) {
          const path = project.resolver.resolveModuleName(
            name,
            dirname(filename),
            undefined,
            { snapshot },
          ).resolvedModule?.resolvedFileName;
          const file = path && program.getSourceFile(path);
          if (file) return file;
        }
        return undefined;
      },
      // A symbol refers to its declarations by handles into their files.
      declarations: (symbol: Sync.Symbol) =>
        symbol.declarations.flatMap((handle) => handle.resolve() ?? []),
      members: (type: Sync.Type) =>
        type.flags & sync.TypeFlags.UnionOrIntersection
          ? (type as Sync.UnionOrIntersectionType).getTypes()
          : [],
      literal: (type: Sync.Type) =>
        type.flags & sync.TypeFlags.StringOrNumberLiteral
          ? String((type as Sync.LiteralType).value)
          : undefined,
      properties: (type: Sync.Type) => checker.getPropertiesOfType(type),
      signatures: (type: Sync.Type) => [
        ...checker.getSignaturesOfType(type, sync.SignatureKind.Call),
        ...checker.getSignaturesOfType(type, sync.SignatureKind.Construct),
      ],
      firstParameter: (signature: Sync.Signature) =>
        signature.getParameters()[0],
    };
    // Its nodes, symbols and types have the classic shape the classifier reads.
    return adapted as unknown as Compiler;
  }

  return {
    findConfig(directory) {
      for (let current = directory; ; current = dirname(current)) {
        const candidate = join(current, 'tsconfig.json');
        if (existsSync(candidate)) return candidate;
        if (dirname(current) === current) return undefined;
      }
    },
    compiler(configPath, filename, text) {
      const project = load(configPath, filename);
      const onDisk = configured(
        project.base,
        configPath,
      )!.program.getSourceFile(filename);
      // Excluded files keep the heuristic; a saved buffer needs no overlay.
      if (!onDisk || onDisk.text === text) {
        project.buffer?.snapshot.dispose();
        project.buffer = undefined;
        return compiler(project, project.base, configPath, filename);
      }
      if (
        project.buffer?.filename !== filename ||
        project.buffer.text !== text
      ) {
        project.buffer?.snapshot.dispose();
        const snapshot = project.base.update({
          fileSystem: fs.createFileSystemLayer([[filename, text]]),
          ensurePrograms: true,
        });
        project.buffer = { filename, text, snapshot };
        // Watch what only the buffer imports, too.
        const { program } = configured(snapshot, configPath)!;
        for (const file of program.getSourceFileNames())
          if (!project.versions.has(file))
            project.versions.set(file, version(file));
      }
      return compiler(project, project.buffer.snapshot, configPath, filename);
    },
  };
}

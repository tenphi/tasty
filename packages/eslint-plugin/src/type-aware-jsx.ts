import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import type ts from 'typescript';
import type { TSESTree } from '@typescript-eslint/utils';
import type { RuleContext } from '@typescript-eslint/utils/ts-eslint';
import { TASTY_MODULES } from './constants.js';
import { changedFiles, version } from './file-stamps.js';
import type { FileStamps } from './file-stamps.js';
import { nativeBackend } from './type-aware-jsx-native.js';

/** Independently managed TypeScript analysis for either linter. */
export interface TypeAwareJSXOptions {
  /** tsconfig path relative to the linter's cwd; otherwise find the nearest one. */
  project?: string;
  /**
   * The package to load TypeScript from, resolved from the linter's cwd, such as
   * `'typescript-7'` while `typescript` stays on 5.6–6.x for typescript-eslint.
   */
  typescript?: string;
}

export type PropKind = 'style' | 'component' | 'unknown';
type TypeScript = typeof ts;
type Classifier = (attribute: TSESTree.JSXAttribute) => PropKind;

/** Node guards and flags. TypeScript 7 numbers its enums differently. */
export type Guards = Pick<
  TypeScript,
  | 'forEachChild'
  | 'isConditionalTypeNode'
  | 'isIdentifier'
  | 'isImportTypeNode'
  | 'isIndexedAccessTypeNode'
  | 'isIntersectionTypeNode'
  | 'isJsxAttribute'
  | 'isMappedTypeNode'
  | 'isParameter'
  | 'isParenthesizedTypeNode'
  | 'isPropertyDeclaration'
  | 'isPropertySignature'
  | 'isTypeAliasDeclaration'
  | 'isTypeReferenceNode'
  | 'isUnionTypeNode'
  | 'SymbolFlags'
  | 'SyntaxKind'
  | 'TypeFlags'
>;

/**
 * What the classifier reads from a compiler, in the classic API's terms.
 * TypeScript 7's checker has the same methods; the rest is adapted here.
 */
export interface Compiler {
  T: Guards;
  checker: ts.TypeChecker;
  /** The linted file as the compiler parsed it, if the project includes it. */
  source: ts.SourceFile | undefined;
  /** The declarations of Tasty that the linted file resolves. */
  tastyModule(): ts.SourceFile | undefined;
  declarations(symbol: ts.Symbol): readonly ts.Declaration[] | undefined;
  /** The parts of a union or an intersection; none for other types. */
  members(type: ts.Type): readonly ts.Type[];
  /** A string or number literal type's value, as a property name. */
  literal(type: ts.Type): string | undefined;
  properties(type: ts.Type): readonly ts.Symbol[];
  /** Call and construct signatures. */
  signatures(type: ts.Type): readonly ts.Signature[];
  firstParameter(signature: ts.Signature): ts.Symbol | undefined;
}

/** A loaded TypeScript: how it finds a project and analyzes a file in it. */
export interface Backend {
  findConfig(directory: string): string | undefined;
  compiler(configPath: string, filename: string, text: string): Compiler;
}

interface Project extends FileStamps {
  config: ts.ParsedCommandLine;
  configVersions: Map<string, string>;
  program?: ts.Program;
  overlay?: { filename: string; text: string };
  sourceFiles: Map<
    string,
    {
      version: string;
      overlayText?: string;
      parseKey: string;
      source: ts.SourceFile;
    }
  >;
  excludedFiles: Map<string, string>;
}

const require = createRequire(import.meta.url);
// By the resolved package entry, so each install is loaded once.
const backends = new Map<string, Backend>();
// All value rules share one classifier for a file, including in Oxlint.
const classifiers = new WeakMap<
  object,
  Map<
    string,
    {
      filename: string;
      text: string;
      classify: Classifier;
    }
  >
>();

/** A package the setting names is the project's, like its tsconfig. */
function projectRequire(cwd: string, name: string): NodeJS.Require {
  const fromProject = createRequire(join(cwd, 'package.json'));
  try {
    fromProject.resolve(name);
    return fromProject;
  } catch {
    return require;
  }
}

/**
 * TypeScript 5.6–6.x has the classic compiler API. TypeScript 7 (the native
 * port) exports only its version from the main entry, and from 7.1 its API from
 * `typescript/sync`, which runs the compiler in a separate process.
 */
function getBackend(cwd: string, name: string | undefined): Backend {
  const id = name ?? 'typescript';
  const load = name ? projectRequire(cwd, name) : require;
  let module: Partial<TypeScript>;
  let entry: string;
  try {
    entry = load.resolve(id);
    const cached = backends.get(entry);
    if (cached) return cached;
    module = load(id) as Partial<TypeScript>;
  } catch {
    throw new Error(
      `tasty: typeAwareJSX requires TypeScript. Install ${id} as a dev dependency.`,
    );
  }
  let backend: Backend;
  if (typeof module.createProgram === 'function') {
    backend = classicBackend(module as TypeScript);
  } else {
    try {
      backend = nativeBackend({
        sync: load(`${id}/sync`),
        ast: load(`${id}/ast`),
        fs: load(`${id}/fs`),
      });
    } catch (cause) {
      throw new Error(
        `tasty: typeAwareJSX requires the TypeScript compiler API, which ${
          module.version ? `${id} ${module.version}` : `the installed ${id}`
        } does not provide. Install TypeScript 5.6–6.x, or 7.1 or later on Node 20.19 or later, as a dev dependency.`,
        { cause },
      );
    }
  }
  backends.set(entry, backend);
  return backend;
}

function classicBackend(T: TypeScript): Backend {
  const projects = new Map<string, Project>();
  return {
    findConfig: (directory) => T.findConfigFile(directory, T.sys.fileExists),
    compiler(configPath, filename, text) {
      const program = getProgram(T, projects, configPath, filename, text);
      return {
        T,
        checker: program.getTypeChecker(),
        source: program.getSourceFile(filename),
        tastyModule() {
          for (const name of TASTY_MODULES) {
            const path = T.resolveModuleName(
              name,
              filename,
              program.getCompilerOptions(),
              T.sys,
            ).resolvedModule?.resolvedFileName;
            const file = path && program.getSourceFile(path);
            if (file) return file;
          }
          return undefined;
        },
        declarations: (symbol) => symbol.declarations,
        members: (type) => (type.isUnionOrIntersection() ? type.types : []),
        literal: (type) =>
          type.isStringLiteral() || type.isNumberLiteral()
            ? String(type.value)
            : undefined,
        properties: (type) => type.getProperties(),
        signatures: (type) => [
          ...type.getCallSignatures(),
          ...type.getConstructSignatures(),
        ],
        firstParameter: (signature) => signature.parameters[0],
      };
    },
  };
}

function changed(versions: Map<string, string>): boolean {
  for (const [filename, previous] of versions) {
    if (version(filename) !== previous) return true;
  }
  return false;
}

function readConfig(
  T: TypeScript,
  configPath: string,
  configVersions: Map<string, string>,
): ts.ParsedCommandLine {
  const config = T.getParsedCommandLineOfConfigFile(
    configPath,
    {},
    {
      ...T.sys,
      readFile(filename) {
        configVersions.set(filename, version(filename));
        return T.sys.readFile(filename);
      },
      onUnRecoverableConfigFileDiagnostic(diagnostic) {
        throw new Error(
          `tasty: ${T.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`,
        );
      },
    },
  );
  if (!config || config.errors.length) {
    throw new Error(
      `tasty: invalid typeAwareJSX project ${configPath}: ${config?.errors
        .map((d) => T.flattenDiagnosticMessageText(d.messageText, '\n'))
        .join('\n')}`,
    );
  }
  return config;
}

function readProject(T: TypeScript, configPath: string): Project {
  const configVersions = new Map<string, string>();
  return {
    config: readConfig(T, configPath, configVersions),
    configVersions,
    versions: new Map(),
    checkedAt: 0,
    sourceFiles: new Map(),
    excludedFiles: new Map(),
  };
}

function getProgram(
  T: TypeScript,
  projects: Map<string, Project>,
  configPath: string,
  filename: string,
  text: string,
): ts.Program {
  let project = projects.get(configPath);
  let rootsChanged = false;
  if (!project || changed(project.configVersions)) {
    project = readProject(T, configPath);
  } else if (
    project.program &&
    !project.program.getSourceFile(filename) &&
    project.excludedFiles.get(filename) !== version(filename)
  ) {
    const refreshed = readProject(T, configPath);
    const previousFiles = project.config.fileNames;
    rootsChanged =
      refreshed.config.fileNames.length !== previousFiles.length ||
      refreshed.config.fileNames.some(
        (file, index) => file !== previousFiles[index],
      );
    if (rootsChanged) project.config = refreshed.config;
    if (!project.config.fileNames.includes(filename))
      project.excludedFiles.set(filename, version(filename));
    else project.excludedFiles.delete(filename);
  }
  // Bound retained compiler graphs in long-lived editor processes.
  projects.delete(configPath);
  projects.set(configPath, project);
  if (projects.size > 3) projects.delete(projects.keys().next().value!);

  const sourcesChanged = changedFiles(project, filename).length > 0;
  const overlay =
    project.excludedFiles.has(filename) &&
    !project.program?.getSourceFile(filename) &&
    !rootsChanged &&
    !sourcesChanged
      ? undefined
      : T.sys.readFile(filename) === text
        ? undefined
        : { filename, text };
  const overlayChanged =
    project.overlay?.filename !== overlay?.filename ||
    project.overlay?.text !== overlay?.text;
  if (!project.program || rootsChanged || overlayChanged || sourcesChanged) {
    const host = T.createCompilerHost(project.config.options, true);
    host.getParsedCommandLine = (path) =>
      readConfig(T, path, project.configVersions);
    const readFile = host.readFile;
    host.readFile = (path) =>
      resolve(path) === overlay?.filename ? overlay.text : readFile(path);
    const getSourceFile = host.getSourceFile;
    host.getSourceFile = (path, options, onError, force) => {
      const key = resolve(path);
      const stamp = version(key);
      const overlayText = key === overlay?.filename ? overlay.text : undefined;
      const parseOptions =
        typeof options === 'number' ? { languageVersion: options } : options;
      const parseKey = [
        parseOptions.languageVersion,
        parseOptions.impliedNodeFormat,
        parseOptions.jsDocParsingMode,
      ].join(':');
      const cached = project.sourceFiles.get(key);
      if (
        !force &&
        cached?.version === stamp &&
        cached.overlayText === overlayText &&
        cached.parseKey === parseKey
      )
        return cached.source;
      const source = getSourceFile(path, options, onError, force);
      if (source)
        project.sourceFiles.set(key, {
          version: stamp,
          overlayText,
          parseKey,
          source,
        });
      else project.sourceFiles.delete(key);
      return source;
    };
    project.program = T.createProgram({
      rootNames: project.config.fileNames,
      options: project.config.options,
      projectReferences: project.config.projectReferences,
      host,
      oldProgram: project.program,
    });
    project.overlay = project.program.getSourceFile(filename)
      ? overlay
      : undefined;
    if (!project.program.getSourceFile(filename))
      project.excludedFiles.set(filename, version(filename));
    project.versions = new Map(
      project.program
        .getSourceFiles()
        .map((file) => [file.fileName, version(file.fileName)]),
    );
    project.checkedAt = Date.now();
    const retained = new Set(
      project.program.getSourceFiles().map((file) => resolve(file.fileName)),
    );
    for (const path of project.sourceFiles.keys()) {
      if (!retained.has(path)) project.sourceFiles.delete(path);
    }
  }
  return project.program;
}

function makeClassifier(compiler: Compiler, text: string): Classifier {
  const { T, checker, source } = compiler;
  // Excluded files and virtual/transformed source keep the existing heuristic.
  if (!source || source.text !== text) return () => 'unknown';
  const moduleFile = compiler.tastyModule();
  const module = moduleFile && checker.getSymbolAtLocation(moduleFile);
  const exports = module ? checker.getExportsOfModule(module) : [];
  const styleTypeSymbols = new Set(
    exports
      ?.filter((s) =>
        ['Styles', 'StyleValue', 'StyleValueStateMap'].includes(s.name),
      )
      .map((s) =>
        s.flags & T.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s,
      ),
  );
  let symbol = exports?.find((s) => s.name === 'Styles');
  if (symbol && symbol.flags & T.SymbolFlags.Alias) {
    symbol = checker.getAliasedSymbol(symbol);
  }
  const styles = symbol && checker.getDeclaredTypeOfSymbol(symbol);
  if (!styles || styles.flags & (T.TypeFlags.Any | T.TypeFlags.Unknown)) {
    return () => 'unknown';
  }
  const styleDeclarations = new Set(
    compiler
      .properties(styles)
      .flatMap((property) => compiler.declarations(property) ?? []),
  );
  const unionParts = (type: ts.Type) =>
    type.flags & T.TypeFlags.Union ? compiler.members(type) : [type];
  // A dependency may resolve a different copy of either package that declares
  // styles.
  function isStyleDeclaration(declaration: ts.Declaration): boolean {
    return (
      styleDeclarations.has(declaration) ||
      /[/\\]node_modules[/\\](?:@tastyle[/\\]core|csstype)[/\\]/.test(
        declaration.getSourceFile().fileName,
      )
    );
  }
  const attributes = new Map<number, ts.JsxAttribute>();
  function collect(node: ts.Node): void {
    if (T.isJsxAttribute(node)) attributes.set(node.getStart(source), node);
    T.forEachChild(node, collect);
  }
  collect(source);

  function referencesStyles(
    node: ts.Node,
    visited = new Set<ts.Node>(),
    bindings = new Map<ts.Symbol, ts.TypeNode>(),
  ): boolean {
    if (visited.has(node)) return false;
    visited.add(node);
    try {
      if (
        T.isPropertySignature(node) ||
        T.isPropertyDeclaration(node) ||
        T.isParameter(node) ||
        T.isTypeAliasDeclaration(node) ||
        T.isMappedTypeNode(node) ||
        T.isParenthesizedTypeNode(node)
      )
        return node.type
          ? referencesStyles(node.type, visited, bindings)
          : false;
      if (T.isIndexedAccessTypeNode(node)) {
        const object = checker.getTypeFromTypeNode(node.objectType);
        const index = checker.getTypeFromTypeNode(node.indexType);
        // Trace the selected property, not unrelated style props on the object.
        return (
          object === styles ||
          unionParts(index).some((key) => {
            const name = compiler.literal(key);
            if (name === undefined) return false;
            const property = checker.getPropertyOfType(object, name);
            return (property && compiler.declarations(property))?.some(
              (declaration) =>
                isStyleDeclaration(declaration) ||
                referencesStyles(declaration, visited, bindings),
            );
          })
        );
      }
      if (T.isTypeReferenceNode(node) || T.isImportTypeNode(node)) {
        const name = T.isTypeReferenceNode(node)
          ? node.typeName
          : node.qualifier;
        let reference = name && checker.getSymbolAtLocation(name);
        if (reference && reference.flags & T.SymbolFlags.Alias) {
          reference = checker.getAliasedSymbol(reference);
        }
        if (reference && styleTypeSymbols.has(reference)) return true;
        const declarations = reference && compiler.declarations(reference);
        if (declarations?.some(isStyleDeclaration)) return true;
        const bound = reference && bindings.get(reference);
        if (bound) return referencesStyles(bound, visited, bindings);
        if (
          declarations?.some((declaration) => {
            if (!T.isTypeAliasDeclaration(declaration)) return false;
            const local = new Map(bindings);
            declaration.typeParameters?.forEach((parameter, index) => {
              const symbol = checker.getSymbolAtLocation(parameter.name);
              const argument = node.typeArguments?.[index] ?? parameter.default;
              if (symbol && argument) local.set(symbol, argument);
            });
            return referencesStyles(declaration.type, visited, local);
          })
        )
          return true;
      }
      if (T.isConditionalTypeNode(node)) {
        // Extract/Exclude-style filters preserve an input value or return never.
        const parameter = (branch: ts.TypeNode) => {
          if (!T.isTypeReferenceNode(branch)) return undefined;
          const symbol = checker.getSymbolAtLocation(branch.typeName);
          return symbol && symbol.flags & T.SymbolFlags.TypeParameter
            ? symbol
            : undefined;
        };
        const trueParameter = parameter(node.trueType);
        const falseParameter = parameter(node.falseType);
        const preservesValue =
          (trueParameter &&
            node.falseType.kind === T.SyntaxKind.NeverKeyword) ||
          (falseParameter &&
            node.trueType.kind === T.SyntaxKind.NeverKeyword) ||
          (trueParameter && trueParameter === falseParameter);
        return (
          Boolean(preservesValue) &&
          (referencesStyles(node.trueType, visited, bindings) ||
            referencesStyles(node.falseType, visited, bindings))
        );
      }
      // Nested fields, function arguments and conditional constraints are content,
      // not evidence that the prop's value itself originates in a style type.
      return (
        (T.isUnionTypeNode(node) || T.isIntersectionTypeNode(node)) &&
        node.types.some((part) => referencesStyles(part, visited, bindings))
      );
    } finally {
      visited.delete(node);
    }
  }

  function unresolved(type: ts.Type): boolean {
    if (
      type.flags &
      (T.TypeFlags.Any |
        T.TypeFlags.Unknown |
        T.TypeFlags.TypeParameter |
        T.TypeFlags.Conditional |
        T.TypeFlags.IndexedAccess |
        T.TypeFlags.Never)
    )
      return true;
    return compiler.members(type).some(unresolved);
  }

  function hasPrimitiveFlag(type: ts.Type, flags: number): boolean {
    return (
      Boolean(type.flags & flags) ||
      (Boolean(type.flags & T.TypeFlags.Intersection) &&
        compiler.members(type).some((part) => hasPrimitiveFlag(part, flags)))
    );
  }

  function unresolvedComponentProp(
    node: ts.JsxAttribute,
    name: string,
  ): boolean {
    const tag = node.parent.parent.tagName;
    const component = checker.getTypeAtLocation(tag);
    return compiler.signatures(component).some((signature) => {
      const parameter = compiler.firstParameter(signature);
      if (!parameter) return false;
      const props = checker.getTypeOfSymbolAtLocation(parameter, tag);
      const property = checker.getPropertyOfType(props, name);
      return property
        ? unresolved(checker.getTypeOfSymbolAtLocation(property, tag))
        : false;
    });
  }

  const results = new Map<number, PropKind>();
  return (attribute) => {
    const start = attribute.range[0];
    const cached = results.get(start);
    if (cached) return cached;
    const node = attributes.get(start);
    let kind: PropKind = 'unknown';
    if (node && node.end === attribute.range[1] && T.isIdentifier(node.name)) {
      const props = checker.getContextualType(node.parent);
      const property =
        props && checker.getPropertyOfType(props, node.name.text);
      const declarations = property && compiler.declarations(property);
      if (property && declarations?.length) {
        const type = checker.getTypeOfSymbolAtLocation(property, node);
        if (
          declarations.some((d) => isStyleDeclaration(d) || referencesStyles(d))
        ) {
          kind = 'style';
        } else if (
          !unresolved(type) &&
          !(
            declarations.some((declaration) =>
              unresolved(checker.getTypeAtLocation(declaration)),
            ) && unresolvedComponentProp(node, node.name.text)
          )
        ) {
          // Broad primitives may be hand-written style props. Preserve checks.
          const nonNullable = checker.getNonNullableType(type);
          const parts = unionParts(nonNullable);
          const primitive =
            T.TypeFlags.StringLike |
            T.TypeFlags.NumberLike |
            T.TypeFlags.BooleanLike |
            T.TypeFlags.BigIntLike;
          const broad =
            T.TypeFlags.String |
            T.TypeFlags.Number |
            T.TypeFlags.Boolean |
            T.TypeFlags.BigInt;
          const broadPrimitive =
            parts.every((part) => hasPrimitiveFlag(part, primitive)) &&
            (Boolean(nonNullable.flags & broad) ||
              parts.some((part) => hasPrimitiveFlag(part, broad)) ||
              parts.every((part) =>
                hasPrimitiveFlag(part, T.TypeFlags.BooleanLike),
              ));
          if (!broadPrimitive) kind = 'component';
        }
      }
    }
    results.set(start, kind);
    return kind;
  };
}

function typeAwareJSXOption(
  context: Pick<RuleContext<string, readonly unknown[]>, 'settings'>,
): boolean | TypeAwareJSXOptions | undefined {
  const settings = context.settings.tasty as
    { typeAwareJSX?: boolean | TypeAwareJSXOptions } | undefined;
  return settings?.typeAwareJSX;
}

/** Whether `settings.tasty.typeAwareJSX` turns the classifier on. */
export function isTypeAwareJSX(
  context: Pick<RuleContext<string, readonly unknown[]>, 'settings'>,
): boolean {
  const option = typeAwareJSXOption(context);
  return option !== undefined && option !== false;
}

/** No compiler is loaded, or program created, unless the setting is enabled. */
export function jsxPropKind(
  context: RuleContext<string, unknown[]>,
  attribute: TSESTree.JSXAttribute,
): PropKind {
  const option = typeAwareJSXOption(context);
  if (option === undefined || option === false) return 'unknown';
  if (
    option !== true &&
    (!option ||
      typeof option !== 'object' ||
      Array.isArray(option) ||
      (option.project !== undefined && typeof option.project !== 'string') ||
      (option.typescript !== undefined &&
        typeof option.typescript !== 'string'))
  )
    throw new Error(
      'tasty: typeAwareJSX must be true, false, or { project?: string, typescript?: string }.',
    );

  const filename = resolve(context.cwd, context.filename);
  const explicit = option === true ? undefined : option.project;
  const typescript = option === true ? undefined : option.typescript;
  const sourceCode = context.sourceCode;
  const project = explicit ? resolve(context.cwd, explicit) : 'nearest';
  const key = `${typescript ?? 'typescript'}:${project}`;
  let byProject = classifiers.get(sourceCode);
  if (!byProject) {
    byProject = new Map();
    classifiers.set(sourceCode, byProject);
  }
  let cached = byProject.get(key);
  if (
    !cached ||
    cached.filename !== filename ||
    cached.text !== sourceCode.text
  ) {
    const backend = getBackend(context.cwd, typescript);
    const configPath = explicit
      ? project
      : backend.findConfig(dirname(filename));
    if (!configPath)
      throw new Error(
        `tasty: typeAwareJSX could not find a tsconfig for ${filename}.`,
      );
    cached = {
      filename,
      text: sourceCode.text,
      classify: makeClassifier(
        backend.compiler(configPath, filename, sourceCode.text),
        sourceCode.text,
      ),
    };
    byProject.set(key, cached);
  }
  return cached.classify(attribute);
}

/** A SourceCode object may be reused by ESLint after dependencies change. */
export function finishJSXAnalysis(
  context: RuleContext<string, unknown[]>,
): void {
  classifiers.delete(context.sourceCode);
}

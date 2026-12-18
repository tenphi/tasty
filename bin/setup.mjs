/**
 * Loads the app's Tasty setup: imports the modules that configure Tasty and
 * picks the copy of @tenphi/tasty they configured. Shared by the `tasty`
 * commands through `cli.mjs`.
 *
 * Every copy of @tenphi/tasty a run can see is tracked by its real folder: a
 * setup module configures the copy it imports, which in a monorepo or with a
 * second version installed need not be the caller's own.
 */
import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect } from './inspect.mjs';
import { canImportReact, loadWithoutReact } from './optional-react.mjs';
import { configChanged, configFingerprint } from './render.mjs';
import { loadJiti } from './tasty-config.mjs';

/** A problem with the setup the caller should report and stop on. */
export class SetupError extends Error {}

/**
 * Prepare to import the `setup` modules: load the copies of Tasty the app can
 * use and note their config before any app code runs. Read the project's
 * tasty.config after this, since it may import app modules too, then call
 * `load(setup)`.
 *
 * - `cwd`: the package whose styles are checked; package paths resolve from it.
 * - `projectDir`: the project root, a second place to resolve package paths.
 * - `ownRoot`: the caller's own @tenphi/tasty, used when the app has none.
 */
export async function openSetup({ cwd, projectDir = cwd, ownRoot }) {
  const copies = new Map();
  const show = (path) => relative(cwd, path) || '.';
  const fingerprints = () =>
    new Map([...copies.values()].map((c) => [c.root, configFingerprint(c.t)]));

  /** Loads a copy of Tasty once; undefined when it has no usable build. */
  async function copyAt(root) {
    if (copies.has(root)) return copies.get(root);
    const build = join(root, 'dist/core/index.js');
    if (!existsSync(build)) return undefined;
    const version = JSON.parse(
      readFileSync(join(root, 'package.json'), 'utf8'),
    ).version;
    // A project that only uses the build-time API has no React to give.
    const reactless = !canImportReact(build);
    if (reactless && !loadWithoutReact(build)) {
      throw new SetupError(
        `@tenphi/tasty ${version} (${show(root)}) needs react, which is not installed, to load on Node ${process.versions.node}. Use Node 20.6 or later, or install react.`,
      );
    }
    let core;
    try {
      core = await import(pathToFileURL(build).href);
    } catch (error) {
      if (!reactless) throw error;
      // A version whose core reads more of React than `React.cache`.
      throw new SetupError(
        `@tenphi/tasty ${version} (${show(root)}) cannot load without react, which is not installed: ${error instanceof Error ? error.message : error}. Install react.`,
        { cause: error },
      );
    }
    if (typeof core.computeStyles !== 'function') return undefined;
    const copy = {
      root,
      version,
      t: core,
      // The config before any setup module ran: Tasty's built-ins.
      defaults: inspect(core),
      setups: [],
    };
    copies.set(root, copy);
    return copy;
  }

  const own = await copyAt(ownRoot);
  const appRoot = tastyRootFrom(cwd);
  const app = appRoot === undefined ? undefined : await copyAt(appRoot);
  const opened = fingerprints();

  /**
   * Import the `setup` modules and choose the copy of Tasty to render with.
   *
   * Returns the chosen copy (`t`, `version`, `root`, and its `defaults`: what
   * `inspect()` read before any setup ran), what each module did (`loaded`),
   * and `warnings` about modules that changed nothing or setups that
   * configured several copies.
   */
  async function load(setup) {
    // Every module's own copy of Tasty is loaded before any module runs, so
    // its defaults are Tasty's, not what an earlier module configured.
    const modules = [];
    for (const spec of setup) {
      const file = resolveSetup(spec, cwd, projectDir);
      const nearRoot = tastyRootFrom(dirname(realpathSync(file)));
      const near = nearRoot === undefined ? undefined : await copyAt(nearRoot);
      modules.push({ spec, file, near });
    }

    // A tasty.config that imports a setup module runs it before this does,
    // so what changed since openSetup() counts for the first module.
    let before = opened;
    const loaded = [];
    for (const { spec, file, near } of modules) {
      for (const [root, fingerprint] of fingerprints()) {
        if (!before.has(root)) before.set(root, fingerprint);
      }
      const jiti = loadJiti(dirname(file), {
        // A module without a default export has none: not its exports.
        interopDefault: false,
        // The app's own Tasty, never a copy jiti compiled for itself.
        nativeModules: ['@tenphi/tasty'],
      });
      let mod;
      try {
        mod = jiti
          ? await jiti.import(file)
          : await import(pathToFileURL(file).href);
      } catch (error) {
        throw new SetupError(
          `cannot import --setup ${spec}: ${importHint(file, error, jiti)}`,
          { cause: error },
        );
      }
      const config = mod.default;
      const isConfig =
        config !== null &&
        typeof config === 'object' &&
        Object.getPrototypeOf(config) === Object.prototype &&
        Object.keys(config).length > 0;
      let changed;
      if (isConfig) {
        const target = near ?? app ?? own;
        try {
          target.t.configure(config);
        } catch (error) {
          throw new SetupError(
            `configure() rejected the default export of ${spec}: ${error instanceof Error ? error.message : error}`,
            { cause: error },
          );
        }
        changed = [target];
      } else {
        changed = [...copies.values()].filter((c) =>
          configChanged(before.get(c.root), configFingerprint(c.t)),
        );
      }
      loaded.push({
        module: spec,
        file,
        configured: isConfig
          ? 'default export'
          : changed.length > 0
            ? 'on import'
            : 'nothing',
        tasty: changed.map((c) => ({ version: c.version, path: show(c.root) })),
      });
      for (const c of changed) c.setups.push(spec);
      before = fingerprints();
    }

    const configured = [...copies.values()].filter((c) => c.setups.length > 0);
    const chosen =
      configured.length === 0
        ? (app ?? own)
        : configured.includes(app)
          ? app
          : configured.reduce((a, b) =>
              b.setups.length > a.setups.length ? b : a,
            );

    const warnings = [];
    for (const entry of loaded.filter((l) => l.configured === 'nothing')) {
      warnings.push(
        `--setup ${entry.module} changed no Tasty config this tool can see. It may call configure() only inside a function, or configure a copy of @tenphi/tasty that neither this package nor the other setup modules use.`,
      );
    }
    if (configured.length > 1) {
      const parts = configured.map(
        (c) => `${c.version} (${show(c.root)}) got ${c.setups.join(', ')}`,
      );
      warnings.push(
        `The --setup modules configure ${configured.length} copies of @tenphi/tasty, so this CSS has only part of the config: ${parts.join('; ')}. This CSS comes from ${chosen.version} (${show(chosen.root)}). The app runs these copies too, each with part of the config: make every package use one version of @tenphi/tasty.`,
      );
    }

    return {
      t: chosen.t,
      version: chosen.version,
      root: chosen.root,
      defaults: chosen.defaults,
      isOwn: chosen === own,
      loaded,
      warnings,
    };
  }

  return { load };
}

/** A file path, or a path inside a package installed in the project. */
function resolveSetup(spec, cwd, projectDir) {
  if (
    /(^|\/)tasty\.config\.[cm]?[jt]s$|(^|\/)tasty\.config\.json$/.test(spec)
  ) {
    throw new SetupError(
      `${spec} only lists names for the ESLint plugin and the editor. Pass the module that calls configure(), or one that default-exports its config.`,
    );
  }
  const asPath = resolve(cwd, spec);
  if (spec.startsWith('.') || isAbsolute(spec) || existsSync(asPath)) {
    if (!existsSync(asPath))
      throw new SetupError(`cannot find --setup ${spec}`);
    return asPath;
  }
  // From the current package first: in a monorepo, each package can install
  // its own version.
  for (const base of new Set([cwd, projectDir])) {
    try {
      return createRequire(join(base, 'noop.js')).resolve(spec);
    } catch {
      // A path the package's exports do not list, such as a file in its dist/.
    }
    for (let dir = base; ; dir = dirname(dir)) {
      const candidate = join(dir, 'node_modules', spec);
      if (existsSync(candidate)) return candidate;
      if (dirname(dir) === dir) break;
    }
  }
  throw new SetupError(`cannot resolve --setup ${spec} from ${cwd}`);
}

/** The real folder of the @tenphi/tasty that code in `dir` imports. */
export function tastyRootFrom(dir) {
  let entry;
  try {
    entry = createRequire(join(dir, 'noop.js')).resolve('@tenphi/tasty');
  } catch {
    return undefined;
  }
  for (let d = dirname(entry); dirname(d) !== d; d = dirname(d)) {
    const manifest = join(d, 'package.json');
    if (
      existsSync(manifest) &&
      JSON.parse(readFileSync(manifest, 'utf8')).name === '@tenphi/tasty'
    ) {
      return realpathSync(d);
    }
  }
  return undefined;
}

function importHint(file, error, jiti) {
  const message = (
    error instanceof Error ? error.message : String(error)
  ).replace(/\.$/, '');
  const code = error && typeof error === 'object' ? error.code : undefined;
  const notFound =
    code === 'ERR_MODULE_NOT_FOUND' || code === 'MODULE_NOT_FOUND';
  if (
    notFound &&
    /Cannot find (?:package|module) 'react(?:\/[^']*)?'/.test(message)
  ) {
    // From @tenphi/tasty's own files: the setup imports its React API.
    return /[\\/]@tenphi[\\/]tasty[\\/]/.test(message)
      ? `${message}. It imports @tenphi/tasty, whose components need react, which is not installed. Import configure() from @tenphi/tasty/core instead, or install react.`
      : `${message}. It needs react, which is not installed. Pass a module that only configures Tasty, or install react.`;
  }
  if (jiti) {
    return notFound
      ? `${message}. Imports resolve as in Node, with or without extensions, but path aliases from tsconfig or the bundler config do not: import such files with a relative path.`
      : message;
  }
  // Without jiti, Node's own import() loads the module.
  const withJiti =
    'With jiti installed, or @tenphi/eslint-plugin-tasty, which brings it, the tools load the module as bundlers do.';
  if (code === 'ERR_UNKNOWN_FILE_EXTENSION') {
    return `${message}. Node cannot import this file type. Pass a module without JSX, a built .js file, or a .ts file on Node 22.18 or later. ${withJiti}`;
  }
  if (notFound && /\.[cm]?tsx?$/.test(file)) {
    return `${message}. Node needs full file extensions in relative imports, and does not read tsconfig paths. ${withJiti}`;
  }
  return message;
}

/** Up to five project files that import Tasty and configure it. */
export function findSetupCandidates(root) {
  const SKIP = new Set([
    'node_modules',
    'dist',
    'build',
    'out',
    'coverage',
    'storybook-static',
  ]);
  const found = [];
  let budget = 5000;
  const walk = (dir, depth) => {
    if (depth > 6 || found.length >= 5) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (found.length >= 5 || --budget < 0) return;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!entry.name.startsWith('.') && !SKIP.has(entry.name)) {
          walk(path, depth + 1);
        }
      } else if (
        /\.[cm]?[jt]sx?$/.test(entry.name) &&
        !/\.(test|spec|stories|d)\.[cm]?[jt]sx?$/.test(entry.name) &&
        !/^tasty\.config\./.test(entry.name)
      ) {
        try {
          if (statSync(path).size > 256 * 1024) continue;
          const text = readFileSync(path, 'utf8');
          if (
            /['"]@tenphi\/tasty(\/[\w/-]*)?['"]/.test(text) &&
            /\b(configure|setGlobalPredefinedStates)\s*\(/.test(text)
          ) {
            found.push(relative(root, path));
          } else if (/^tasty[\w.-]*\.config\.[cm]?[jt]s$/.test(entry.name)) {
            found.push(relative(root, path));
          }
        } catch {
          // Unreadable files are not candidates.
        }
      }
    }
  };
  walk(root, 0);
  return found;
}

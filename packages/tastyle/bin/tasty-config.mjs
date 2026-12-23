/**
 * Reads the tasty.config files that `@tenphi/eslint-plugin-tasty` reads for a
 * folder, so `tastyle config-sync` compares `configure()` with the lists lint
 * really checks. The plugin finds and merges them with the same code,
 * `config-files.mjs`. Also reads the `setup` field, which names the modules that
 * configure Tasty.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  findConfigFiles,
  findConfigInDir,
  mergeConfigs,
  parseConfigText,
  readConfigChain,
  resolvePackageDir,
} from './config-files.mjs';

const PLUGIN_PACKAGE = '@tenphi/eslint-plugin-tasty';

/**
 * The tasty.config the ESLint plugin uses for files in `dir`, or undefined
 * when the project has no tasty.config file of its own there.
 *
 * Returns `{ file, files, config, builtIn, warnings, setupWarnings }`:
 * - `file`: the nearest project config file;
 * - `files`: every project file read, in merge order (`extends` included);
 * - `config`: the merged config, `functions` holding `funcs` too, and `setup`
 *   from the nearest file that sets it, with `.` paths resolved, and
 *   `setupFile`, that file;
 * - `builtIn`: the names that @tenphi/tasty's own config lists;
 * - `warnings`: what the plugin would warn about and ignore;
 * - `setupWarnings`: a `setup` field the tools ignore.
 *
 * When a file cannot be read, returns `{ file, error }` with the warnings.
 */
export async function readLintConfig(dir) {
  const found = findConfigFiles(dir);
  if (!found || found.own.length === 0) return undefined;
  const [file] = found.own;

  const files = [];
  const warnings = [];
  const setupWarnings = [];
  let config = {};
  let builtIn = new Set();

  if (found.builtIn) {
    try {
      // Tasty's built-in names. Its `setup`, if it ever had one, is not the app's.
      const {
        setup: _setup,
        setupFile: _setupFile,
        ...base
      } = await readChain(found.builtIn, {
        files: [],
        warnings,
        setupWarnings,
      });
      config = base;
      builtIn = new Set(Object.values(base).filter(Array.isArray).flat());
    } catch (error) {
      warnings.push(
        `Could not read ${shown(found.builtIn)}, so Tasty's built-in names are not counted: ${messageOf(error)}`,
      );
    }
  }

  try {
    for (const own of [...found.own].reverse()) {
      config = mergeConfigs(
        config,
        await readChain(own, { files, warnings, setupWarnings }),
      );
    }
  } catch (error) {
    return { file, error: messageOf(error), warnings, setupWarnings };
  }

  const { funcs, ...rest } = config;
  if (rest.functions === undefined && funcs !== undefined) {
    rest.functions = funcs;
  }
  return {
    file,
    files: [...new Set(files)],
    config: rest,
    builtIn,
    warnings,
    setupWarnings,
  };
}

/**
 * The tasty.config whose `setup` the tools use for a package with no
 * tasty.config of its own: the nearest one above it, up to the repository
 * root. Lint does not read it for the package, but a monorepo's root config
 * can name the setup that every package shares.
 */
export async function readSetupConfig(dir) {
  for (let current = resolve(dir); ; current = dirname(current)) {
    if (findConfigInDir(current)) return readLintConfig(current);
    if (existsSync(join(current, '.git')) || dirname(current) === current) {
      return undefined;
    }
  }
}

/**
 * One config file merged over the chain it extends. Appends every file read
 * to `notes.files`, and what is ignored to `notes.warnings` and
 * `notes.setupWarnings`.
 */
async function readChain(file, notes) {
  const files = [];
  const chain = readConfigChain(file, {
    warn: (message) => notes.warnings.push(message),
    fail: (message) => {
      throw new Error(message);
    },
    show: shown,
    check: (config, path) => {
      // A file is read before the one it extends, and merged after it.
      files.unshift(path);
      return checkSetup(config, path, notes.setupWarnings);
    },
  });

  let step = chain.next();
  while (!step.done) {
    const path = step.value;
    const loaded = await loadFile(path).catch((error) => {
      throw new Error(`cannot load ${shown(path)}: ${messageOf(error)}`, {
        cause: error,
      });
    });
    step = chain.next(loaded);
  }
  notes.files.push(...files);
  return step.value;
}

/** The config with its `setup` paths resolved, or without a `setup` of the wrong shape. */
function checkSetup({ setup, ...config }, path, setupWarnings) {
  if (setup === undefined) return config;
  const modules = [].concat(setup);
  if (!modules.every((spec) => typeof spec === 'string' && spec.length > 0)) {
    setupWarnings.push(
      `${shown(path)}: 'setup' must be a module path or a list of them. It is ignored.`,
    );
    return config;
  }
  return {
    ...config,
    setup: modules.map((spec) =>
      spec.startsWith('.') ? resolve(dirname(path), spec) : spec,
    ),
    setupFile: path,
  };
}

/** A path as the person sees it: relative to the current folder. */
function shown(path) {
  return relative(process.cwd(), path) || '.';
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Load a config file as the plugin does: with jiti, which the plugin depends
 * on, else with Node's import(). When neither works, as for a .ts file under
 * node_modules, where Node strips no types, read the object literal that
 * `export default` names.
 */
async function loadFile(path) {
  if (path.endsWith('.json')) return JSON.parse(readFileSync(path, 'utf8'));
  let failure;
  try {
    const jiti = loadJiti(dirname(path));
    const mod = jiti
      ? await jiti.import(path)
      : await import(pathToFileURL(path).href);
    const config = mod?.default ?? mod;
    if (config && typeof config === 'object') return config;
  } catch (error) {
    failure = error;
  }
  let parsed;
  try {
    parsed = parseConfigText(readFileSync(path, 'utf8'));
  } catch {
    // Why the file did not load says more.
  }
  if (parsed === undefined && failure) throw failure;
  return parsed;
}

/**
 * jiti from `dir`, from the ESLint plugin, which depends on it, or from here;
 * undefined when none of them has it. `options` go to createJiti().
 */
export function loadJiti(dir, options = {}) {
  const pluginDir = resolvePackageDir(PLUGIN_PACKAGE, dir);
  const bases = [
    join(dir, 'noop.js'),
    ...(pluginDir ? [join(pluginDir, 'package.json')] : []),
    fileURLToPath(import.meta.url),
  ];
  for (const base of bases) {
    try {
      const { createJiti } = createRequire(base)('jiti');
      return createJiti(base, { moduleCache: false, ...options });
    } catch {
      // Not installed where this base resolves from.
    }
  }
  return undefined;
}

/**
 * Reads the tasty.config files that `@tenphi/eslint-plugin-tasty` reads for a
 * folder, merged the way it merges them, so tasty:config-sync compares
 * `configure()` with the lists lint really checks. Also reads the `setup`
 * field, which names the modules that configure Tasty.
 *
 * What the plugin does, and this file copies (its `src/config.ts`):
 * - It reads every tasty.config.* from the folder up to the nearest folder
 *   with a package.json, merged from the farthest to the nearest.
 * - Under them, as a base, it merges the tasty.config.* that @tenphi/tasty
 *   ships, which lists Tasty's built-in tokens.
 * - Each file merges the chain it `extends` first. A relative `extends` must
 *   name a file; a package name finds the package's tasty.config.*, or a file
 *   inside the package.
 * - Lists are unioned; `false` turns a check off where the plugin allows it,
 *   and a list of the wrong shape is ignored with a warning.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** The file names the plugin looks for, in its order. */
const CONFIG_FILES = [
  'tasty.config.ts',
  'tasty.config.js',
  'tasty.config.mjs',
  'tasty.config.json',
];

/** List keys, and whether `false` (turning the check off) is allowed. */
const LIST_KEYS = {
  tokens: true,
  units: true,
  functions: true,
  funcs: true,
  states: false,
  presets: false,
  recipes: false,
  styles: false,
};

const TASTY_PACKAGE = '@tenphi/tasty';

/**
 * The tasty.config the ESLint plugin uses for files in `dir`, or undefined
 * when the project has no tasty.config file of its own there.
 *
 * Returns `{ file, files, config, builtIn, warnings }`:
 * - `file`: the nearest project config file;
 * - `files`: every project file read, in merge order (`extends` included);
 * - `config`: the merged lists, `functions` holding `funcs` too, and `setup`
 *   from the nearest file that sets it, with `.` paths resolved, and
 *   `setupFile`, that file;
 * - `builtIn`: the names that @tenphi/tasty's own config lists;
 * - `warnings`: what the plugin would warn about and ignore.
 *
 * When a file cannot be read, returns `{ file, error }` instead.
 */
export async function readLintConfig(dir) {
  const root = findProjectRoot(resolve(dir));
  if (!root) return undefined;
  // The nearest first; merged from the farthest.
  const own = collectConfigFiles(resolve(dir), root);
  if (own.length === 0) return undefined;

  const warnings = [];
  const files = [];
  let config = {};
  let builtIn = new Set();
  try {
    const packageDir = resolvePackageDir(TASTY_PACKAGE, root);
    const packageConfig = packageDir ? findConfigInDir(packageDir) : undefined;
    if (packageConfig) {
      // Tasty's built-in names. Its `setup`, if it ever had one, is not the app's.
      const {
        setup: _setup,
        setupFile: _setupFile,
        ...base
      } = await readChain(packageConfig, [], warnings);
      config = base;
      builtIn = new Set(Object.values(base).filter(Array.isArray).flat());
    }
    for (const file of [...own].reverse()) {
      config = merge(config, await readChain(file, files, warnings));
    }
  } catch (error) {
    return {
      file: own[0],
      error: error instanceof Error ? error.message : String(error),
    };
  }

  if (config.functions === undefined && config.funcs !== undefined) {
    config.functions = config.funcs;
  }
  delete config.funcs;
  return { file: own[0], files, config, builtIn, warnings };
}

/** The nearest folder at or above `dir` with a package.json. */
function findProjectRoot(dir) {
  for (let current = dir; ; current = dirname(current)) {
    if (existsSync(join(current, 'package.json'))) return current;
    if (dirname(current) === current) return undefined;
  }
}

/** The config files from `dir` up to `root`, the nearest first. */
function collectConfigFiles(dir, root) {
  const files = [];
  for (let current = dir; ; current = dirname(current)) {
    const file = findConfigInDir(current);
    if (file) files.push(file);
    if (current === root || dirname(current) === current) return files;
  }
}

function findConfigInDir(dir) {
  for (const name of CONFIG_FILES) {
    const file = join(dir, name);
    if (existsSync(file)) return file;
  }
  return undefined;
}

/** A config file at `path`, with or without its extension, or in that folder. */
function findConfigFile(path) {
  for (const ext of ['', '.ts', '.js', '.mjs', '.json']) {
    if (isFile(path + ext)) return path + ext;
  }
  return statSync(path, { throwIfNoEntry: false })?.isDirectory()
    ? findConfigInDir(path)
    : undefined;
}

/** A path as the person sees it: relative to the current folder. */
function shown(path) {
  return relative(process.cwd(), path) || '.';
}

function isFile(path) {
  return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
}

/** A package's folder, found through node_modules from `dir` upward. */
function resolvePackageDir(name, dir) {
  for (let current = dir; ; current = dirname(current)) {
    const candidate = join(current, 'node_modules', ...name.split('/'));
    if (existsSync(join(candidate, 'package.json'))) return candidate;
    if (dirname(current) === current) return undefined;
  }
}

/**
 * One config file merged over the chain it extends. Appends every file read
 * to `files`.
 */
async function readChain(file, files, warnings, seen = new Set()) {
  const path = resolve(file);
  if (seen.has(path)) {
    warnings.push(
      `${shown(path)} is extended again by its own extends chain. The cycle is ignored.`,
    );
    return {};
  }
  seen.add(path);

  let own;
  try {
    own = await loadFile(path);
  } catch (error) {
    throw new Error(
      `cannot load ${shown(path)}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  if (!own || typeof own !== 'object' || Array.isArray(own)) {
    warnings.push(
      `${shown(path)}: the config must be an object. It is ignored.`,
    );
    own = {};
  }
  own = checkShapes(own, path, warnings);

  let parent = {};
  const parentFile = resolveExtends(own.extends, path, warnings);
  if (parentFile) parent = await readChain(parentFile, files, warnings, seen);
  files.push(path);

  const config = merge(parent, own);
  if (typeof own.setup === 'string' || Array.isArray(own.setup)) {
    config.setup = []
      .concat(own.setup)
      .filter((spec) => typeof spec === 'string')
      .map((spec) =>
        spec.startsWith('.') ? resolve(dirname(path), spec) : spec,
      );
    config.setupFile = path;
  }
  return config;
}

/** The lists of `own` the plugin reads, with wrong shapes left out. */
function checkShapes(own, path, warnings) {
  const checked = { ...own };
  for (const [key, allowsFalse] of Object.entries(LIST_KEYS)) {
    const value = checked[key];
    if (
      value === undefined ||
      (value === false && allowsFalse) ||
      (Array.isArray(value) && value.every((item) => typeof item === 'string'))
    ) {
      continue;
    }
    warnings.push(
      `${shown(path)}: '${key}' must be ${allowsFalse ? 'false or ' : ''}a list of names, so lint ignores it.`,
    );
    delete checked[key];
  }
  return checked;
}

/** The parent's lists with the child's merged in, as the plugin merges them. */
function merge(parent, child) {
  const result = { ...parent };
  for (const key of Object.keys(LIST_KEYS)) {
    const value = child[key];
    if (value === undefined) continue;
    result[key] =
      value !== false && Array.isArray(parent[key])
        ? [...new Set([...parent[key], ...value])]
        : value;
  }
  if (child.setup !== undefined) {
    result.setup = child.setup;
    result.setupFile = child.setupFile;
  }
  return result;
}

/** The file `extends` names, or undefined when it names nothing usable. */
function resolveExtends(target, path, warnings) {
  if (target === undefined) return undefined;
  if (typeof target !== 'string' || target === '') {
    warnings.push(
      `${shown(path)}: 'extends' must be a config path or a package name. It is ignored.`,
    );
    return undefined;
  }
  const dir = dirname(path);
  if (target.startsWith('.') || target.startsWith('/')) {
    const parent = resolve(dir, target);
    if (!isFile(parent)) {
      throw new Error(
        `${shown(path)}: 'extends' points to ${shown(parent)}, which is not a file.`,
      );
    }
    return parent;
  }
  // `@scope/pkg/path/to/config` names a file inside the package.
  const name = target
    .split('/')
    .slice(0, target.startsWith('@') ? 2 : 1)
    .join('/');
  const subpath = target.slice(name.length + 1);
  const packageDir = resolvePackageDir(name, dir);
  const parent = packageDir
    ? subpath
      ? findConfigFile(join(packageDir, subpath))
      : findConfigInDir(packageDir)
    : undefined;
  if (!parent) {
    warnings.push(
      `${shown(path)}: 'extends' names '${target}', which has no tasty.config to read. It is ignored.`,
    );
  }
  return parent;
}

/**
 * Import a config file. Node imports `.js` and `.mjs`, and `.ts` from 22.18
 * on; older Node falls back to jiti, the optional peer Tasty already uses for
 * config files, when the project or Tasty can resolve it.
 */
async function loadFile(path) {
  if (path.endsWith('.json')) return JSON.parse(readFileSync(path, 'utf8'));
  try {
    return (await import(pathToFileURL(path).href)).default;
  } catch (error) {
    const code = error && typeof error === 'object' ? error.code : undefined;
    if (code !== 'ERR_UNKNOWN_FILE_EXTENSION') throw error;
    const jiti = loadJiti(dirname(path));
    if (!jiti) {
      throw new Error(
        `TypeScript needs Node 22.18 or later, or the jiti package.`,
        { cause: error },
      );
    }
    return jiti.import(path, { default: true });
  }
}

function loadJiti(dir) {
  const own = fileURLToPath(import.meta.url);
  for (const base of [join(dir, 'noop.js'), own]) {
    try {
      const { createJiti } = createRequire(base)('jiti');
      return createJiti(base, { moduleCache: false });
    } catch {
      // Not installed where this base resolves from.
    }
  }
  return undefined;
}

/**
 * Reads the tasty.config files that `@tenphi/eslint-plugin-tasty` reads for a
 * folder, merged the way it merges them, so `tasty config-sync` compares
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
 * - It loads a file with jiti, and when that fails, reads the object literal
 *   of its `export default` as text.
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
const PLUGIN_PACKAGE = '@tenphi/eslint-plugin-tasty';

/**
 * The tasty.config the ESLint plugin uses for files in `dir`, or undefined
 * when the project has no tasty.config file of its own there.
 *
 * Returns `{ file, files, config, builtIn, warnings, setupWarnings }`:
 * - `file`: the nearest project config file;
 * - `files`: every project file read, in merge order (`extends` included);
 * - `config`: the merged lists, `functions` holding `funcs` too, and `setup`
 *   from the nearest file that sets it, with `.` paths resolved, and
 *   `setupFile`, that file;
 * - `builtIn`: the names that @tenphi/tasty's own config lists;
 * - `warnings`: what the plugin would warn about and ignore;
 * - `setupWarnings`: a `setup` field the tools ignore.
 *
 * When a file cannot be read, returns `{ file, error }` with the warnings.
 */
export async function readLintConfig(dir) {
  const root = findProjectRoot(resolve(dir));
  if (!root) return undefined;
  // The nearest first; merged from the farthest.
  const own = collectConfigFiles(resolve(dir), root);
  if (own.length === 0) return undefined;

  const notes = { files: [], warnings: [], setupWarnings: [] };
  let config = {};
  let builtIn = new Set();

  const packageDir = resolvePackageDir(TASTY_PACKAGE, root);
  const packageConfig = packageDir ? findConfigInDir(packageDir) : undefined;
  if (packageConfig) {
    try {
      // Tasty's built-in names. Its `setup`, if it ever had one, is not the app's.
      const {
        setup: _setup,
        setupFile: _setupFile,
        ...base
      } = await readChain(packageConfig, { ...notes, files: [] });
      config = base;
      builtIn = new Set(Object.values(base).filter(Array.isArray).flat());
    } catch (error) {
      notes.warnings.push(
        `Could not read ${shown(packageConfig)}, so Tasty's built-in names are not counted: ${messageOf(error)}`,
      );
    }
  }

  try {
    for (const file of [...own].reverse()) {
      config = merge(config, await readChain(file, notes));
    }
  } catch (error) {
    return {
      file: own[0],
      error: messageOf(error),
      warnings: notes.warnings,
      setupWarnings: notes.setupWarnings,
    };
  }

  if (config.functions === undefined && config.funcs !== undefined) {
    config.functions = config.funcs;
  }
  delete config.funcs;
  return {
    file: own[0],
    files: [...new Set(notes.files)],
    config,
    builtIn,
    warnings: notes.warnings,
    setupWarnings: notes.setupWarnings,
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

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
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
 * to `notes.files`, and what it ignores to `notes.warnings` and
 * `notes.setupWarnings`.
 */
async function readChain(file, notes, seen = new Set()) {
  const path = resolve(file);
  if (seen.has(path)) {
    notes.warnings.push(
      `${shown(path)} is extended again by its own extends chain. The cycle is ignored.`,
    );
    return {};
  }
  seen.add(path);

  let own;
  try {
    own = await loadFile(path);
  } catch (error) {
    throw new Error(`cannot load ${shown(path)}: ${messageOf(error)}`, {
      cause: error,
    });
  }
  if (!own || typeof own !== 'object' || Array.isArray(own)) {
    notes.warnings.push(
      `${shown(path)}: the config must be an object. It is ignored.`,
    );
    own = {};
  }
  own = checkShapes(own, path, notes);
  if (own.setup !== undefined) {
    own.setup = []
      .concat(own.setup)
      .map((spec) =>
        spec.startsWith('.') ? resolve(dirname(path), spec) : spec,
      );
    own.setupFile = path;
  }

  let parent = {};
  const parentFile = resolveExtends(own.extends, path, notes.warnings);
  if (parentFile) parent = await readChain(parentFile, notes, seen);
  notes.files.push(path);
  return merge(parent, own);
}

/** The fields of `own` the tools read, with wrong shapes left out. */
function checkShapes(own, path, notes) {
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
    notes.warnings.push(
      `${shown(path)}: '${key}' must be ${allowsFalse ? 'false or ' : ''}a list of names, so lint ignores it.`,
    );
    delete checked[key];
  }
  const { setup } = checked;
  if (
    setup !== undefined &&
    ![]
      .concat(setup)
      .every((spec) => typeof spec === 'string' && spec.length > 0)
  ) {
    notes.setupWarnings.push(
      `${shown(path)}: 'setup' must be a module path or a list of them. It is ignored.`,
    );
    delete checked.setup;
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
  const parsed = parseConfigText(readFileSync(path, 'utf8'));
  if (parsed !== undefined || !failure) return parsed;
  throw failure;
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

/**
 * The plugin's fallback: the object literal after `export default`, with
 * comments, imports and simple type syntax removed, evaluated on its own.
 * Undefined when there is none, or it does not evaluate.
 */
function parseConfigText(source) {
  const stripped = stripComments(source).replace(/^\s*import\s+.*?;\s*$/gm, '');
  const match = /export\s+default\s+/.exec(stripped);
  if (!match) return undefined;
  const literal = balancedBraces(stripped, match.index + match[0].length);
  if (!literal) return undefined;
  const plain = literal
    .replace(/\bas\s+const\b/g, '')
    .replace(/\bsatisfies\s+[A-Z]\w*(?:<[^>]*>)?/g, '')
    .replace(/\bas\s+[A-Z]\w*(?:<[^>]*>)?/g, '');
  try {
    return new Function(`return (${plain})`)();
  } catch {
    return undefined;
  }
}

function stripComments(source) {
  let result = '';
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      result += ch;
      i++;
      while (i < source.length && source[i] !== ch) {
        if (source[i] === '\\') result += source[i++];
        if (i < source.length) result += source[i++];
      }
      if (i < source.length) result += source[i++];
    } else if (ch === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end === -1 ? source.length : end + 2;
    } else if (ch === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') i++;
    } else {
      result += source[i++];
    }
  }
  return result;
}

function balancedBraces(content, start) {
  if (content[start] !== '{') return undefined;
  let depth = 0;
  for (let i = start; i < content.length; i++) {
    const ch = content[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      i++;
      while (i < content.length && content[i] !== ch) {
        if (content[i] === '\\') i++;
        i++;
      }
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    if (depth === 0) return content.slice(start, i + 1);
  }
  return undefined;
}

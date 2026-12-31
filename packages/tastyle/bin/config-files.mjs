/**
 * Finds, checks and merges `tasty.config` files, the lists of names lint and
 * the editor know.
 *
 * The `tastyle` commands use this file, and `@tastyle/eslint-plugin`
 * compiles it into its build (`packages/eslint-plugin/src/tasty-source.ts`), so
 * both read a project the same way. It imports only Node's own modules, and it
 * never loads a config itself: the plugin has to do that synchronously, and the
 * commands can't.
 *
 * - The configs of a folder are every tasty.config.* from it up to the nearest
 *   folder with a package.json, merged from the farthest to the nearest.
 * - Under them, as a base, goes the tasty.config.* that @tastyle/core ships,
 *   which lists Tasty's built-in tokens.
 * - Each file merges the chain it `extends` first.
 */
import { existsSync, realpathSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

/**
 * How a reader of config files says what it finds.
 *
 * @typedef {object} ConfigHost
 * @property {(message: string) => void} warn Something is ignored.
 * @property {(message: string, path: string) => never} fail The file at `path`
 *   is needed and missing. It has to throw.
 * @property {(path: string) => string} show A path as messages print it.
 * @property {(config: Record<string, any>, path: string) => Record<string, any>} check
 *   Checks what only this reader knows about a config, and returns the config to
 *   use.
 */

const CORE = '@tastyle/core';

/**
 * The packages that bring the engine. An app usually lists one of them and not
 * the engine itself, and pnpm then links the engine only next to that package.
 */
const DEPENDENTS = ['@tastyle/react', '@tastyle/compiler', '@tastyle/astro'];

/** The names a config file can have. The first one found in a folder counts. */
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
  states: false,
  presets: false,
  recipes: false,
  styles: false,
  baseStyleProps: false,
  importSources: false,
  ownedSources: false,
};

/** Keys that Tasty's runtime config (`configure()`) holds as objects. */
const RUNTIME_OBJECT_KEYS = [
  'tokens',
  'units',
  'functions',
  'states',
  'presets',
  'recipes',
];

// ============================================================================
// Finding files
// ============================================================================

/**
 * The config files for the files in `dir`: the project's own, the nearest
 * first, and the one @tastyle/core ships. Undefined outside a package.
 *
 * @param {string} dir
 * @returns {{ own: string[], builtIn: string | undefined } | undefined}
 */
export function findConfigFiles(dir) {
  const root = findProjectRoot(dir);
  if (!root) return undefined;

  const own = [];
  for (let current = resolve(dir); ; current = dirname(current)) {
    const file = findConfigInDir(current);
    if (file) own.push(file);
    if (current === root) break;
  }

  const tasty = resolveTasty(root);
  return { own, builtIn: tasty && findConfigInDir(tasty) };
}

/**
 * The nearest folder at or above `dir` with a package.json.
 *
 * @param {string} dir
 * @returns {string | undefined}
 */
export function findProjectRoot(dir) {
  return findUp(dir, (current) =>
    existsSync(join(current, 'package.json')) ? current : undefined,
  );
}

/**
 * The real folder of the engine, `@tastyle/core`, that code in `dir` runs.
 *
 * @param {string} dir
 * @returns {string | undefined}
 */
export function resolveTasty(dir) {
  const found = resolveNearest([CORE, ...DEPENDENTS], dir);
  if (!found || found.name === CORE) return found?.dir;
  return resolvePackageDir(CORE, found.dir);
}

/**
 * A package's real folder, found through node_modules from `dir` upward. pnpm
 * links packages, and only next to the real folder are the package's own
 * dependencies, such as a config it extends.
 *
 * In a Yarn PnP project only PnP answers. Node does not read node_modules
 * there, so a copy in a folder above is not the one the code imports.
 *
 * @param {string} name
 * @param {string} dir
 * @returns {string | undefined}
 */
export function resolvePackageDir(name, dir) {
  return resolveNearest([name], dir)?.dir;
}

/**
 * The first of the packages in the nearest folder that has one: in a monorepo,
 * a folder above can have another version.
 */
function resolveNearest(names, dir) {
  const pnp = findPnpApi(dir);
  if (pnp) {
    for (const name of names) {
      try {
        return { name, dir: pnp.resolveToUnqualified(name, join(dir, '/')) };
      } catch {
        // The project does not list the package.
      }
    }
    return undefined;
  }
  return findUp(dir, (current) => {
    const modules = join(current, 'node_modules');
    const name = names.find((n) =>
      existsSync(join(modules, n, 'package.json')),
    );
    return name && { name, dir: realpathSync(join(modules, name)) };
  });
}

/** The API of Yarn PnP, when it resolves what code in `dir` imports. */
function findPnpApi(dir) {
  // PnP sets this. Without it, `require` would look for a package of that name
  // in each folder above, for each file that lint reads.
  if (!process.versions.pnp) return undefined;
  try {
    const pnp = createRequire(join(dir, 'noop.js'))('pnpapi');
    // It has no locator for the folders in `pnpIgnorePatterns`, which use
    // node_modules.
    return pnp.findPackageLocator(join(dir, '/')) ? pnp : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The config file in `dir` itself.
 *
 * @param {string} dir
 * @returns {string | undefined}
 */
export function findConfigInDir(dir) {
  return CONFIG_FILES.map((name) => join(dir, name)).find((path) =>
    existsSync(path),
  );
}

/**
 * The first answer `find` gives for `dir` and the folders above it.
 *
 * @param {string} dir
 * @template T
 * @param {(dir: string) => T | undefined} find
 * @returns {T | undefined}
 */
function findUp(dir, find) {
  for (let current = resolve(dir); ; current = dirname(current)) {
    const found = find(current);
    if (found || dirname(current) === current) return found;
  }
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

function isFile(path) {
  return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
}

// ============================================================================
// Reading a file with the chain it extends
// ============================================================================

/**
 * Reads a config and the configs it extends. Yields the path of each file to
 * load, takes back what the file exports, and returns the merged config:
 *
 *     const chain = readConfigChain(file, host);
 *     let step = chain.next();
 *     while (!step.done) step = chain.next(load(step.value));
 *     return step.value;
 *
 * @param {string} file
 * @param {ConfigHost} host
 * @param {Set<string>} [seen]
 * @returns {Generator<string, Record<string, any>, unknown>}
 */
export function* readConfigChain(file, host, seen = new Set()) {
  const path = resolve(file);
  if (seen.has(path)) {
    host.warn(
      `${host.show(path)} is extended again by its own extends chain. The cycle is ignored.`,
    );
    return {};
  }
  seen.add(path);

  let config = yield path;
  if (!isPlainObject(config)) {
    host.warn(
      `${host.show(path)}: the config must be an object. It is ignored.`,
    );
    config = {};
  }
  const { extends: target, ...own } = checkShapes(
    host.check(config, path),
    path,
    host,
  );

  const parent = resolveExtends(target, path, host);
  return parent
    ? mergeConfigs(yield* readConfigChain(parent, host, seen), own)
    : own;
}

/**
 * The parent with the child merged in: lists are joined, `false` or a value of
 * another kind replaces what the parent has.
 *
 * @param {Record<string, any>} parent
 * @param {Record<string, any>} child
 * @returns {Record<string, any>}
 */
export function mergeConfigs(parent, child) {
  const result = { ...parent };
  for (const [key, value] of Object.entries(child)) {
    if (value === undefined) continue;
    const isList = key in LIST_KEYS || key === 'protectedComponents';
    if (isList && Array.isArray(parent[key]) && Array.isArray(value)) {
      result[key] = [...new Set([...parent[key], ...value])];
    } else if (key === 'styleFunctions') {
      result[key] = { ...parent[key], ...value };
    } else {
      result[key] = value;
    }
  }
  return result;
}

/**
 * The config without the known keys that have the wrong shape, so
 * `states: '@mobile'` is not read character by character.
 */
function checkShapes(config, path, host) {
  const checked = { ...config };
  const hint = runtimeConfigHint(config);
  const ignore = (key, expected) => {
    host.warn(
      `${host.show(path)}: ignoring '${key}', which must be ${expected}, not ${describe(checked[key])}.${hint}`,
    );
    delete checked[key];
  };

  for (const [key, allowsFalse] of Object.entries(LIST_KEYS)) {
    const value = checked[key];
    if (
      value === undefined ||
      (value === false && allowsFalse) ||
      isListOfNames(value)
    ) {
      continue;
    }
    ignore(key, `${allowsFalse ? 'false or ' : ''}a list of names`);
  }
  if (
    checked.styleFunctions !== undefined &&
    !isPlainObject(checked.styleFunctions)
  ) {
    ignore('styleFunctions', 'an object keyed by function name');
  }
  return checked;
}

/**
 * A sentence for a config that looks like the one `configure()` takes. Empty
 * for any other.
 *
 * @param {Record<string, any>} config
 * @returns {string}
 */
export function runtimeConfigHint(config) {
  return RUNTIME_OBJECT_KEYS.some((key) => isPlainObject(config[key]))
    ? " It looks like Tasty's runtime config, which the ESLint plugin does not read."
    : '';
}

/**
 * The file `extends` names, or undefined when it names nothing usable. A path
 * has to name a file. A package name finds the package's tasty.config.*, or a
 * file inside the package.
 */
function resolveExtends(target, path, host) {
  if (target === undefined) return undefined;
  const ignore = (problem) => {
    host.warn(`${host.show(path)}: 'extends' ${problem}. It is ignored.`);
    return undefined;
  };
  if (typeof target !== 'string' || target === '') {
    return ignore(
      `must be a config path or a package name, not ${JSON.stringify(target)}`,
    );
  }

  const dir = dirname(path);
  if (target.startsWith('.') || target.startsWith('/')) {
    const parent = resolve(dir, target);
    if (isFile(parent)) return parent;
    return host.fail(
      `${host.show(path)}: 'extends' points to ${host.show(parent)}, which is not a file.`,
      parent,
    );
  }

  // `@scope/pkg/path/to/config` names a file inside the package.
  const parts = target.split('/');
  const name = parts.slice(0, target.startsWith('@') ? 2 : 1).join('/');
  const subpath = target.slice(name.length + 1);
  const packageDir = resolvePackageDir(name, dir);
  if (!packageDir) {
    return ignore(
      `names '${name}', which cannot be resolved from ${host.show(dir)}`,
    );
  }
  if (!subpath) {
    return (
      findConfigInDir(packageDir) ??
      ignore(
        `names '${target}', which has no tasty.config.* at ${host.show(packageDir)}`,
      )
    );
  }
  const file = join(packageDir, subpath);
  return (
    findConfigFile(file) ??
    ignore(`names '${target}', but ${host.show(file)} is not a config file`)
  );
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isListOfNames(value) {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function describe(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) {
    return isListOfNames(value) ? 'a list' : 'a list with a non-string entry';
  }
  return isPlainObject(value) ? 'an object' : `a ${typeof value}`;
}

// ============================================================================
// Reading a file as text
// ============================================================================

/**
 * The object literal after `export default`, evaluated on its own with
 * comments, imports and simple type syntax removed. It is for a file that does
 * not load. Undefined when the file has no such literal; throws when the literal
 * does not evaluate.
 *
 * @param {string} source
 * @returns {unknown}
 */
export function parseConfigText(source) {
  const stripped = stripComments(source).replace(/^\s*import\s+.*?;\s*$/gm, '');
  const match = /export\s+default\s+/.exec(stripped);
  if (!match) return undefined;
  const literal = balancedBraces(stripped, match.index + match[0].length);
  if (!literal) return undefined;

  const plain = literal
    .replace(/\bas\s+const\b/g, '')
    .replace(/\bsatisfies\s+[A-Z]\w*(?:<[^>]*>)?/g, '')
    .replace(/\bas\s+[A-Z]\w*(?:<[^>]*>)?/g, '');
  return new Function(`return (${plain})`)();
}

function stripComments(source) {
  let result = '';
  let i = 0;
  while (i < source.length) {
    if (isQuote(source[i])) {
      const end = skipQuoted(source, i);
      result += source.slice(i, end);
      i = end;
    } else if (source.startsWith('/*', i)) {
      const end = source.indexOf('*/', i + 2);
      i = end === -1 ? source.length : end + 2;
    } else if (source.startsWith('//', i)) {
      const end = source.indexOf('\n', i);
      i = end === -1 ? source.length : end;
    } else {
      result += source[i++];
    }
  }
  return result;
}

function balancedBraces(source, start) {
  if (source[start] !== '{') return undefined;
  let depth = 0;
  let i = start;
  while (i < source.length) {
    if (isQuote(source[i])) {
      i = skipQuoted(source, i);
      continue;
    }
    if (source[i] === '{') depth++;
    else if (source[i] === '}') depth--;
    i++;
    if (depth === 0) return source.slice(start, i);
  }
  return undefined;
}

function isQuote(char) {
  return char === '"' || char === "'" || char === '`';
}

/** The index after the quoted text that starts at `start`. */
function skipQuoted(source, start) {
  let i = start + 1;
  while (i < source.length && source[i] !== source[start]) {
    i += source[i] === '\\' ? 2 : 1;
  }
  return Math.min(i + 1, source.length);
}

/**
 * Reads the project's `tasty.config` file: the name lists the ESLint plugin
 * and the editor check against, its optional `setup` pointer, and the files it
 * `extends`. Shared by `tasty:styles` and the `tasty-mcp` server.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const TASTY_CONFIG_FILES = [
  'tasty.config.ts',
  'tasty.config.mts',
  'tasty.config.js',
  'tasty.config.mjs',
  'tasty.config.json',
];

/** The name lists a tasty.config file can hold, as `configure()` names them. */
export const LISTS = ['tokens', 'units', 'functions', 'states', 'presets'];
/** The lists only the ESLint plugin reads. */
export const LINT_LISTS = ['recipes', 'styles'];

/**
 * The nearest tasty.config file at or above `dir`. The search stops at the
 * first folder with a `.git` entry, the root of the repository.
 */
export function findTastyConfig(dir) {
  for (let current = resolve(dir); ; current = dirname(current)) {
    for (const name of TASTY_CONFIG_FILES) {
      const file = join(current, name);
      if (existsSync(file)) return file;
    }
    if (existsSync(join(current, '.git')) || dirname(current) === current) {
      return undefined;
    }
  }
}

/**
 * Load a tasty.config file and the files it `extends`, merged as the ESLint
 * plugin merges them: the parent first, then this file's names added to its
 * lists. `false` turns a list's check off, also when the parent sets it.
 * `setup` paths resolve from the file that declares them.
 *
 * Returns `{ file, files, config }`, where `files` is every file read.
 */
export async function readTastyConfig(file, seen = new Set()) {
  const path = resolve(file);
  if (seen.has(path)) {
    throw new Error(`${path} extends itself through ${[...seen].join(' → ')}`);
  }
  seen.add(path);

  const own = await loadFile(path);
  if (!own || typeof own !== 'object' || Array.isArray(own)) {
    throw new Error(`${path} must export an object`);
  }

  let parent = { files: [], config: {} };
  if (typeof own.extends === 'string') {
    parent = await readTastyConfig(
      resolveFrom(dirname(path), own.extends),
      seen,
    );
  }

  const config = { ...parent.config };
  for (const key of [...LISTS, ...LINT_LISTS]) {
    if (own[key] === undefined) continue;
    config[key] =
      own[key] === false || !Array.isArray(config[key])
        ? own[key]
        : [...new Set([...config[key], ...own[key]])];
  }
  if (own.setup !== undefined) {
    config.setup = []
      .concat(own.setup)
      .map((spec) =>
        spec.startsWith('.') ? resolve(dirname(path), spec) : spec,
      );
  }

  return { file: path, files: [...parent.files, path], config };
}

function resolveFrom(dir, spec) {
  if (spec.startsWith('.') || isAbsolute(spec)) return resolve(dir, spec);
  return createRequire(join(dir, 'noop.js')).resolve(spec);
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
        `Node cannot import ${path}: TypeScript needs Node 22.18 or later, or the jiti package.`,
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

/**
 * Resolves an import to the file it names, for the Babel plugin to read the
 * base that `tastyStatic(base, styles)` extends from another module.
 *
 * It follows what a TypeScript project's bundler would, in this order:
 *
 * 1. the plugin's `resolve` option, when it returns a path;
 * 2. relative and absolute paths;
 * 3. `#` specifiers through the nearest package.json `imports`;
 * 4. tsconfig.json (or jsconfig.json) `paths` and `baseUrl`, with `extends`
 *    and `references`;
 * 5. packages in `node_modules` (and the package itself), through `exports`,
 *    else `module`, `main` or `index`;
 * 6. Node's own `require.resolve`, for layouts such as Yarn PnP.
 *
 * A path without an extension gets the source ones (`.ts`, `.tsx`, …, `.js`);
 * a `.js` path also finds the `.ts` file next to it, as TypeScript's ESM
 * imports name it.
 */

import * as fs from 'fs';
import { createRequire } from 'node:module';
import * as path from 'path';

/**
 * The plugin's `resolve` option: maps an import to a file path, absolute or
 * relative to the importing file. A non-string result leaves the import to
 * the built-in resolution.
 */
export type ResolveImportOption = (
  source: string,
  importer: string,
) => string | null | undefined | false;

/** An import the plugin can't map to a file. */
export class ImportResolutionError extends Error {}

const SOURCE_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
];

/** TypeScript files an import with a JavaScript extension can name. */
const TS_FOR_JS: Record<string, string[]> = {
  '.js': ['.ts', '.tsx'],
  '.jsx': ['.tsx'],
  '.mjs': ['.mts'],
  '.cjs': ['.cts'],
};

/**
 * `exports` and `imports` conditions, first without `require`: the base is
 * read from module syntax, so an ESM target is preferred to a CommonJS one.
 */
const ESM_CONDITIONS = new Set([
  'import',
  'module',
  'module-sync',
  'node',
  'browser',
  'development',
  'production',
  'default',
]);
const ALL_CONDITIONS = new Set([...ESM_CONDITIONS, 'require']);

/**
 * Resolves `source`, imported by the file `importer`, to the absolute path
 * of its source file, or `null` when nothing matches. Throws when the
 * `resolve` option returns a path that is not a file.
 */
export function resolveImport(
  source: string,
  importer: string,
  custom?: ResolveImportOption,
): string | null {
  const dir = path.dirname(importer);

  if (custom) {
    const target = custom(source, importer);

    if (typeof target === 'string' && target) {
      const file = resolveFile(path.resolve(dir, target));

      if (!file) {
        throw new ImportResolutionError(
          `The \`resolve\` option mapped '${source}' to '${target}', ` +
            'which is not a file.',
        );
      }

      return file;
    }
  }

  if (isRelative(source) || path.isAbsolute(source)) {
    return resolveFile(path.resolve(dir, source));
  }

  // Path aliases are the project's: files from a package keep their own. As in
  // TypeScript, they come before the imports, because one can be `#/*`.
  if (!isInNodeModules(importer)) {
    const file = resolveWithTsconfig(source, dir);

    if (file) return file;
  }

  if (source.startsWith('#')) {
    return resolvePackageImports(source, dir);
  }

  return resolvePackage(source, dir) ?? resolveWithRequire(source, importer);
}

function isRelative(source: string): boolean {
  return (
    source === '.' ||
    source === '..' ||
    source.startsWith('./') ||
    source.startsWith('../')
  );
}

function isInNodeModules(file: string): boolean {
  return file.split(/[\\/]/).includes('node_modules');
}

function statOf(file: string): fs.Stats | undefined {
  try {
    return fs.statSync(file);
  } catch {
    return undefined;
  }
}

function isSourceFile(file: string): boolean {
  return !/\.d\.[cm]?ts$/.test(file) && (statOf(file)?.isFile() ?? false);
}

function realpath(file: string): string {
  try {
    return fs.realpathSync(file);
  } catch {
    return file;
  }
}

/**
 * The source file a path names: the path itself, its TypeScript twin, the
 * path with a source extension, or the folder's `index` file. The result is
 * a real path, so a symlinked workspace package reads as one file.
 */
function resolveFile(target: string): string | null {
  if (isSourceFile(target)) return realpath(target);

  const ext = path.extname(target);
  const tsExtensions = TS_FOR_JS[ext];

  if (tsExtensions) {
    const stem = target.slice(0, -ext.length);

    for (const tsExt of tsExtensions) {
      if (isSourceFile(stem + tsExt)) return realpath(stem + tsExt);
    }
  }

  for (const sourceExt of SOURCE_EXTENSIONS) {
    if (isSourceFile(target + sourceExt)) {
      return realpath(target + sourceExt);
    }
  }

  if (statOf(target)?.isDirectory()) {
    for (const sourceExt of SOURCE_EXTENSIONS) {
      const index = path.join(target, `index${sourceExt}`);

      if (isSourceFile(index)) return realpath(index);
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// JSON files
// ---------------------------------------------------------------------------

const jsonCache = new Map<
  string,
  { mtimeMs: number; size: number; value: unknown }
>();

/**
 * Reads a JSON file, or a JSON-with-comments one such as tsconfig.json;
 * `undefined` when it is missing or invalid. Cached until the file changes.
 */
function readJson(file: string, withComments = false): unknown {
  const stat = statOf(file);

  if (!stat?.isFile()) return undefined;

  const cached = jsonCache.get(file);

  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached.value;
  }

  let value: unknown;

  try {
    const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    value = withComments ? parseJsonWithComments(text) : JSON.parse(text);
  } catch {
    value = undefined;
  }

  jsonCache.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, value });

  return value;
}

/** Calls `visit` for each character outside a JSON string literal. */
function scanOutsideStrings(
  text: string,
  visit: (index: number) => number | undefined,
): string {
  let result = '';
  let index = 0;

  while (index < text.length) {
    if (text[index] === '"') {
      let end = index + 1;

      while (end < text.length && text[end] !== '"') {
        end += text[end] === '\\' ? 2 : 1;
      }

      result += text.slice(index, end + 1);
      index = end + 1;
      continue;
    }

    const skipTo = visit(index);

    if (skipTo !== undefined) {
      index = skipTo;
      continue;
    }

    result += text[index];
    index++;
  }

  return result;
}

/** Parses JSON with comments and trailing commas, as tsconfig.json allows. */
function parseJsonWithComments(text: string): unknown {
  const withoutComments = scanOutsideStrings(text, (index) => {
    if (text.startsWith('//', index)) {
      const end = text.indexOf('\n', index);
      return end < 0 ? text.length : end;
    }

    if (text.startsWith('/*', index)) {
      const end = text.indexOf('*/', index + 2);
      return end < 0 ? text.length : end + 2;
    }

    return undefined;
  });

  const withoutTrailingCommas = scanOutsideStrings(withoutComments, (index) =>
    withoutComments[index] === ',' &&
    /^\s*[}\]]/.test(withoutComments.slice(index + 1))
      ? index + 1
      : undefined,
  );

  return JSON.parse(withoutTrailingCommas);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// ---------------------------------------------------------------------------
// tsconfig.json paths
// ---------------------------------------------------------------------------

interface PathMapping {
  /** Absolute `baseUrl` */
  baseUrl?: string;
  paths?: Record<string, unknown>;
  /** Folder that `paths` targets are relative to */
  pathsBase: string;
}

/** What a config and the configs it extends set, with where each was set. */
interface CompilerPaths {
  baseUrl?: { value: string; dir: string };
  paths?: { value: Record<string, unknown>; dir: string };
}

const tsconfigByDir = new Map<string, string | null>();

/** The nearest tsconfig.json, or jsconfig.json, at or above `dir`. */
function findTsconfig(dir: string): string | null {
  const visited: string[] = [];
  let current = dir;
  let found: string | null = null;

  for (;;) {
    const cached = tsconfigByDir.get(current);

    if (cached !== undefined) {
      found = cached;
      break;
    }

    visited.push(current);

    const config = ['tsconfig.json', 'jsconfig.json']
      .map((name) => path.join(current, name))
      .find(isFile);

    if (config) {
      found = config;
      break;
    }

    const parent = path.dirname(current);

    if (parent === current) break;

    current = parent;
  }

  for (const visitedDir of visited) tsconfigByDir.set(visitedDir, found);

  return found;
}

function isFile(file: string): boolean {
  return statOf(file)?.isFile() ?? false;
}

function resolveWithTsconfig(source: string, dir: string): string | null {
  const config = findTsconfig(dir);

  if (!config) return null;

  for (const mapping of tsconfigMappings(config)) {
    const file = resolveWithMapping(source, mapping);

    if (file) return file;
  }

  return null;
}

/**
 * The path mappings of a config, then those of the configs it references:
 * a solution-style tsconfig.json (Vite's templates) keeps them in
 * tsconfig.app.json.
 */
function tsconfigMappings(config: string): PathMapping[] {
  const configs = [config];
  const json = readJson(config, true);

  if (isObject(json) && Array.isArray(json.references)) {
    for (const reference of json.references) {
      if (!isObject(reference) || typeof reference.path !== 'string') {
        continue;
      }

      const target = path.resolve(path.dirname(config), reference.path);
      const file = statOf(target)?.isDirectory()
        ? path.join(target, 'tsconfig.json')
        : target;

      if (isFile(file)) configs.push(file);
    }
  }

  return configs.flatMap((file) => {
    const mapping = toMapping(
      readCompilerPaths(file, new Set()),
      path.dirname(file),
    );

    return mapping ? [mapping] : [];
  });
}

function readCompilerPaths(file: string, seen: Set<string>): CompilerPaths {
  if (seen.has(file)) return {};

  seen.add(file);

  const json = readJson(file, true);

  if (!isObject(json)) return {};

  let result: CompilerPaths = {};
  const bases =
    typeof json.extends === 'string'
      ? [json.extends]
      : Array.isArray(json.extends)
        ? json.extends
        : [];

  // Later bases override earlier ones, and the config overrides them all.
  for (const base of bases) {
    if (typeof base !== 'string') continue;

    const baseFile = resolveExtends(base, file);

    if (baseFile) result = { ...result, ...readCompilerPaths(baseFile, seen) };
  }

  const options = json.compilerOptions;
  const dir = path.dirname(file);

  if (isObject(options)) {
    if (typeof options.baseUrl === 'string') {
      result.baseUrl = { value: options.baseUrl, dir };
    }

    if (isObject(options.paths)) {
      result.paths = { value: options.paths, dir };
    }
  }

  return result;
}

function resolveExtends(base: string, fromFile: string): string | null {
  if (isRelative(base) || path.isAbsolute(base)) {
    const target = path.resolve(path.dirname(fromFile), base);

    return (
      [target, `${target}.json`, path.join(target, 'tsconfig.json')].find(
        (candidate) => statOf(candidate)?.isFile(),
      ) ?? null
    );
  }

  const require = createRequire(fromFile);

  for (const candidate of [base, `${base}.json`, `${base}/tsconfig.json`]) {
    try {
      return require.resolve(candidate);
    } catch {
      // Try the next form.
    }
  }

  return null;
}

/**
 * The mapping a config sets, relative to the right folders: `baseUrl` to the
 * config that sets it, `paths` to `baseUrl` or else to the config that sets
 * them, and `${configDir}` to the folder of the config in use.
 */
function toMapping(
  options: CompilerPaths,
  configDir: string,
): PathMapping | null {
  const substitute = (value: string) =>
    value.replaceAll('${configDir}', configDir);
  const baseUrl = options.baseUrl
    ? path.resolve(options.baseUrl.dir, substitute(options.baseUrl.value))
    : undefined;

  if (!options.paths && !baseUrl) return null;

  const paths = options.paths
    ? Object.fromEntries(
        Object.entries(options.paths.value).map(([pattern, targets]) => [
          pattern,
          Array.isArray(targets)
            ? targets.map((target) =>
                typeof target === 'string' ? substitute(target) : target,
              )
            : targets,
        ]),
      )
    : undefined;

  return {
    baseUrl,
    paths,
    pathsBase: baseUrl ?? options.paths?.dir ?? configDir,
  };
}

function resolveWithMapping(
  source: string,
  mapping: PathMapping,
): string | null {
  if (mapping.paths) {
    const match = matchPathPattern(Object.keys(mapping.paths), source);
    const targets = match ? mapping.paths[match.pattern] : undefined;

    if (match && Array.isArray(targets)) {
      for (const target of targets) {
        if (typeof target !== 'string') continue;

        // TypeScript allows one `*` per target; replacing every one keeps
        // that result, as `exports` patterns do.
        const file = resolveFile(
          path.resolve(mapping.pathsBase, target.replaceAll('*', match.star)),
        );

        if (file) return file;
      }
    }
  }

  return mapping.baseUrl
    ? resolveFile(path.resolve(mapping.baseUrl, source))
    : null;
}

/**
 * The `paths` pattern TypeScript picks for `source`: an exact one, else the
 * `*` pattern with the longest prefix.
 */
function matchPathPattern(
  patterns: string[],
  source: string,
): { pattern: string; star: string } | null {
  if (patterns.includes(source) && !source.includes('*')) {
    return { pattern: source, star: '' };
  }

  let best: { pattern: string; star: string; prefix: number } | null = null;

  for (const pattern of patterns) {
    const star = pattern.indexOf('*');

    if (star < 0 || pattern.indexOf('*', star + 1) >= 0) continue;

    const prefix = pattern.slice(0, star);
    const suffix = pattern.slice(star + 1);

    if (
      source.length >= prefix.length + suffix.length &&
      source.startsWith(prefix) &&
      source.endsWith(suffix) &&
      (!best || prefix.length > best.prefix)
    ) {
      best = {
        pattern,
        star: source.slice(prefix.length, source.length - suffix.length),
        prefix: prefix.length,
      };
    }
  }

  return best;
}

// ---------------------------------------------------------------------------
// Packages
// ---------------------------------------------------------------------------

/** The nearest package.json at or above `dir`, with its folder. */
function findPackageJson(
  dir: string,
): { dir: string; json: Record<string, unknown> } | null {
  for (let current = dir; ; current = path.dirname(current)) {
    const json = readJson(path.join(current, 'package.json'));

    if (isObject(json)) return { dir: current, json };

    if (path.dirname(current) === current) return null;
  }
}

function resolvePackageImports(source: string, dir: string): string | null {
  const scope = findPackageJson(dir);

  if (!scope || !isObject(scope.json.imports)) return null;

  const target = resolveConditionalMap(scope.json.imports, source);

  if (!target) return null;

  return target.startsWith('./')
    ? resolveFile(path.resolve(scope.dir, target))
    : resolvePackage(target, scope.dir);
}

function parsePackageSpecifier(
  source: string,
): { name: string; subpath: string } | null {
  const parts = source.split('/');
  const nameLength = source.startsWith('@') ? 2 : 1;

  if (parts.length < nameLength || parts.slice(0, nameLength).some((p) => !p)) {
    return null;
  }

  const rest = parts.slice(nameLength).join('/');

  return {
    name: parts.slice(0, nameLength).join('/'),
    subpath: rest ? `./${rest}` : '.',
  };
}

function resolvePackage(source: string, dir: string): string | null {
  const specifier = parsePackageSpecifier(source);

  if (!specifier) return null;

  // A package can import itself by name, through its own `exports`.
  const scope = findPackageJson(dir);

  if (
    scope &&
    scope.json.name === specifier.name &&
    scope.json.exports != null
  ) {
    return resolveInPackage(scope.dir, scope.json, specifier.subpath);
  }

  for (let current = dir; ; current = path.dirname(current)) {
    if (path.basename(current) !== 'node_modules') {
      const packageDir = path.join(current, 'node_modules', specifier.name);

      if (statOf(packageDir)?.isDirectory()) {
        const json = readJson(path.join(packageDir, 'package.json'));

        return resolveInPackage(
          packageDir,
          isObject(json) ? json : {},
          specifier.subpath,
        );
      }
    }

    if (path.dirname(current) === current) return null;
  }
}

function resolveInPackage(
  packageDir: string,
  json: Record<string, unknown>,
  subpath: string,
): string | null {
  if (json.exports != null) {
    const target = resolveExports(json.exports, subpath);

    return target ? resolveFile(path.resolve(packageDir, target)) : null;
  }

  if (subpath !== '.') return resolveFile(path.join(packageDir, subpath));

  for (const field of ['module', 'main']) {
    const entry = json[field];

    if (typeof entry === 'string') {
      const file = resolveFile(path.resolve(packageDir, entry));

      if (file) return file;
    }
  }

  return resolveFile(path.join(packageDir, 'index'));
}

/** The file a package's `exports` maps `subpath` to. */
function resolveExports(exports: unknown, subpath: string): string | null {
  // `"exports": "./x.js"`, an array, or a map of conditions: all mean ".".
  const map =
    isObject(exports) && Object.keys(exports).some((key) => key.startsWith('.'))
      ? exports
      : { '.': exports };
  const target = resolveConditionalMap(map, subpath);

  return target?.startsWith('./') ? target : null;
}

/**
 * Resolves `request` through an `exports` or `imports` map: an exact key,
 * else the `*` key with the longest prefix, then its conditions.
 */
function resolveConditionalMap(
  map: Record<string, unknown>,
  request: string,
): string | null {
  let key: string | undefined;
  let star = '';

  if (request in map && !request.includes('*')) {
    key = request;
  } else {
    let bestPrefix = -1;

    for (const candidate of Object.keys(map)) {
      const index = candidate.indexOf('*');

      if (index < 0 || candidate.indexOf('*', index + 1) >= 0) continue;

      const prefix = candidate.slice(0, index);
      const suffix = candidate.slice(index + 1);

      if (
        request.length >= candidate.length - 1 &&
        request.startsWith(prefix) &&
        request.endsWith(suffix) &&
        prefix.length > bestPrefix
      ) {
        key = candidate;
        bestPrefix = prefix.length;
        star = request.slice(prefix.length, request.length - suffix.length);
      }
    }
  }

  if (key === undefined) return null;

  return (
    resolveTarget(map[key], star, ESM_CONDITIONS) ??
    resolveTarget(map[key], star, ALL_CONDITIONS)
  );
}

function resolveTarget(
  target: unknown,
  star: string,
  conditions: Set<string>,
): string | null {
  if (typeof target === 'string') return target.replaceAll('*', star);

  if (Array.isArray(target)) {
    for (const item of target) {
      const resolved = resolveTarget(item, star, conditions);

      if (resolved) return resolved;
    }

    return null;
  }

  if (isObject(target)) {
    // The map's own order decides, as in Node.
    for (const [condition, value] of Object.entries(target)) {
      if (!conditions.has(condition)) continue;

      const resolved = resolveTarget(value, star, conditions);

      if (resolved) return resolved;
    }
  }

  return null;
}

function resolveWithRequire(source: string, importer: string): string | null {
  try {
    const resolved = createRequire(importer).resolve(source);

    // A built-in module resolves to its bare name.
    return path.isAbsolute(resolved) ? resolveFile(resolved) : null;
  } catch {
    return null;
  }
}

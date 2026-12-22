import { existsSync, readFileSync, statSync } from 'fs';
import { dirname, join, resolve } from 'path';

import { createJiti } from 'jiti';
import semver from 'semver';

import type { ResolvedConfig, TastyValidationConfig } from './types.js';
import { DEFAULT_IMPORT_SOURCES } from './constants.js';
import {
  findConfigFiles,
  findProjectRoot,
  mergeConfigs,
  parseConfigText,
  readConfigChain,
  resolvePackageDir,
  runtimeConfigHint,
} from './tasty-source.js';
import { version as pluginVersion } from './version.js';

interface CachedConfig {
  /** The resolved config, or the error that loading it failed with. */
  result: ResolvedConfig | Error;
  fileMtimes: Map<string, number>;
}

const configCache = new Map<string, CachedConfig>();

/**
 * Every key a config may carry; anything else is a typo or from a newer plugin.
 * Typed against the config interface so a new key cannot be missed here.
 */
const KNOWN_KEYS = new Set(
  Object.keys({
    extends: true,
    requires: true,
    tokens: true,
    units: true,
    functions: true,
    funcs: true,
    states: true,
    presets: true,
    recipes: true,
    styles: true,
    baseStyleProps: true,
    importSources: true,
    ownedSources: true,
    styleFunctions: true,
    protectedComponents: true,
    // The Tasty VS Code extension reads these from the same file.
    presetDescriptions: true,
    stateDescriptions: true,
    // Tasty's harness tools read this from the same file.
    setup: true,
  } satisfies Record<keyof TastyValidationConfig, true>),
);

const warnings = new Set<string>();

/** A config problem worth a message but not a failed run, said once per process. */
function warnOnce(message: string): void {
  if (warnings.has(message)) return;
  warnings.add(message);
  console.warn(`[eslint-plugin-tasty] ${message}`);
}

/** Fails the run when the installed plugin is outside the config's `requires`. */
function checkRequires(config: TastyValidationConfig, configPath: string) {
  const range: unknown = config.requires;
  if (range === undefined) return;
  if (
    typeof range !== 'string' ||
    range.trim() === '' ||
    semver.validRange(range) === null
  ) {
    throw new Error(
      `tasty: ${configPath}: 'requires' must be a semver range of @tenphi/eslint-plugin-tasty versions, such as '>=1.13.0'.`,
    );
  }
  // A snapshot of the next release still satisfies `>=` the current one.
  if (!semver.satisfies(pluginVersion, range, { includePrerelease: true })) {
    throw new Error(
      `tasty: ${configPath} requires @tenphi/eslint-plugin-tasty ${range}, but ${pluginVersion} is installed. Upgrade the plugin.`,
    );
  }
}

/** Warns about keys the plugin does not read, which are typos or too new for it. */
function checkKeys(config: Record<string, unknown>, configPath: string) {
  const unknown = Object.keys(config).filter(
    (key) => !KNOWN_KEYS.has(key) && key !== '__esModule',
  );
  if (unknown.length === 0) return;

  const keys = unknown.map((key) => `'${key}'`).join(', ');
  const hint =
    runtimeConfigHint(config) ||
    ` Check the spelling, or upgrade @tenphi/eslint-plugin-tasty (${pluginVersion} is installed) if the config was written for a newer version.`;
  warnOnce(
    `${configPath}: ignoring unknown ${unknown.length === 1 ? 'key' : 'keys'} ${keys}.${hint}`,
  );
}

/** The local files a config imports, whose changes make it stale. */
function extractImportPaths(configPath: string): string[] {
  const source = readFileSync(configPath, 'utf-8');
  const configDir = dirname(configPath);
  const paths: string[] = [];
  const re = /^\s*import\s+.*?\s+from\s+['"]([^'"]+)['"]/gm;
  let m;

  while ((m = re.exec(source)) !== null) {
    const specifier = m[1];

    if (!specifier.startsWith('.')) continue;

    const abs = resolve(configDir, specifier);

    for (const ext of ['', '.ts', '.js', '.mjs', '.tsx', '.jsx']) {
      const candidate = abs + ext;

      if (existsSync(candidate)) {
        paths.push(candidate);
        break;
      }
    }
  }

  return paths;
}

function loadRawConfig(configPath: string): unknown {
  if (configPath.endsWith('.json')) {
    return JSON.parse(readFileSync(configPath, 'utf-8'));
  }

  // Try jiti first — it resolves imports and TypeScript natively.
  try {
    const jiti = createJiti(dirname(configPath), { moduleCache: false });
    const mod = jiti(configPath) as Record<string, unknown>;
    const config = mod.default ?? mod;
    if (config && typeof config === 'object') return config;
  } catch {
    // Fall through to text-based parsing.
  }

  // Fallback: text-based extraction (no import support).
  try {
    return parseConfigText(readFileSync(configPath, 'utf-8')) ?? {};
  } catch (err) {
    console.warn(
      `[eslint-plugin-tasty] Failed to parse config file ${configPath}: ${err instanceof Error ? err.message : err}`,
    );
    return {};
  }
}

/**
 * Loads a config and the chain it extends. Every file read (or expected) is
 * pushed to `touched`, whose mtimes decide when the result, or a failure, is
 * stale.
 */
function loadConfigChain(
  configPath: string,
  touched: string[],
): TastyValidationConfig {
  const chain = readConfigChain(configPath, {
    warn: warnOnce,
    fail: (message, path) => {
      // Watched, so creating the file clears the cached failure.
      touched.push(path);
      throw new Error(`tasty: ${message}`);
    },
    show: (path) => path,
    check: (config, path) => {
      checkRequires(config, path);
      checkKeys(config, path);
      return config;
    },
  });

  let step = chain.next();
  while (!step.done) {
    const path = step.value;
    touched.push(path);
    const config = loadRawConfig(path);
    touched.push(...extractImportPaths(path));
    step = chain.next(config);
  }
  return step.value;
}

function toResolved(config: TastyValidationConfig): ResolvedConfig {
  return {
    tokens: config.tokens ?? [],
    units: config.units ?? [],
    // `funcs` is the v2 spelling; `functions` wins when both are present.
    functions: config.functions ?? config.funcs ?? [],
    states: config.states ?? [],
    presets: config.presets ?? [],
    recipes: config.recipes ?? [],
    styles: config.styles ?? [],
    baseStyleProps: config.baseStyleProps ?? [],
    importSources: config.importSources ?? DEFAULT_IMPORT_SOURCES,
    ownedSources: config.ownedSources ?? [],
    styleFunctions: config.styleFunctions ?? {},
    protectedComponents: config.protectedComponents || [],
  };
}

const DEFAULT_CONFIG: ResolvedConfig = {
  tokens: [],
  units: [],
  functions: [],
  states: [],
  presets: [],
  recipes: [],
  styles: [],
  baseStyleProps: [],
  importSources: DEFAULT_IMPORT_SOURCES,
  ownedSources: [],
  styleFunctions: {},
  protectedComponents: [],
};

function getMtimes(paths: string[]): Map<string, number> {
  const mtimes = new Map<string, number>();
  for (const p of paths) {
    try {
      mtimes.set(p, statSync(p).mtimeMs);
    } catch {
      mtimes.set(p, -1);
    }
  }
  return mtimes;
}

function mtimesMatch(
  cached: Map<string, number>,
  current: Map<string, number>,
): boolean {
  if (cached.size !== current.size) return false;
  for (const [path, mtime] of cached) {
    if (current.get(path) !== mtime) return false;
  }
  return true;
}

const tastyVersionCache = new Map<
  string,
  { mtime: number; version: string | null }
>();

/**
 * The version of `@tenphi/tasty` installed for the project `filePath` belongs
 * to, or `null` when it cannot be found. Rules whose fixes need a newer Tasty
 * check it, so `--fix` never writes syntax the installed Tasty cannot render.
 */
export function getInstalledTastyVersion(filePath: string): string | null {
  const projectRoot = findProjectRoot(dirname(resolve(filePath)));
  if (!projectRoot) return null;

  const pkgDir = resolvePackageDir('@tenphi/tasty', projectRoot);
  if (!pkgDir) return null;

  const pkgJson = join(pkgDir, 'package.json');
  let mtime: number;
  try {
    mtime = statSync(pkgJson).mtimeMs;
  } catch {
    return null;
  }

  const cached = tastyVersionCache.get(pkgJson);
  if (cached?.mtime === mtime) return cached.version;

  let version: string | null = null;
  try {
    const parsed = JSON.parse(readFileSync(pkgJson, 'utf-8')) as {
      version?: unknown;
    };
    if (typeof parsed.version === 'string') version = parsed.version;
  } catch {
    // An unreadable manifest is the same as no Tasty at all.
  }

  tastyVersionCache.set(pkgJson, { mtime, version });
  return version;
}

export function loadConfig(filePath: string): ResolvedConfig {
  const found = findConfigFiles(dirname(resolve(filePath)));
  if (!found) return DEFAULT_CONFIG;

  // From the base to the nearest file, which has the last word.
  const configFiles = [...found.own].reverse();
  if (found.builtIn) configFiles.unshift(found.builtIn);
  if (configFiles.length === 0) return DEFAULT_CONFIG;

  const cacheKey = configFiles.join('\0');

  const cached = configCache.get(cacheKey);
  if (
    cached &&
    mtimesMatch(cached.fileMtimes, getMtimes([...cached.fileMtimes.keys()]))
  ) {
    if (cached.result instanceof Error) throw cached.result;
    return cached.result;
  }

  // A failure is cached too: oxlint keeps linting after a plugin error, and
  // every rule on every file would otherwise reload the chain to fail again.
  const touched: string[] = [];
  let result: ResolvedConfig | Error;
  try {
    const merged = configFiles
      .map((path) => loadConfigChain(path, touched))
      .reduce(mergeConfigs);
    result = toResolved(merged);
  } catch (error) {
    result = error instanceof Error ? error : new Error(String(error));
  }

  configCache.set(cacheKey, { result, fileMtimes: getMtimes(touched) });
  if (result instanceof Error) throw result;
  return result;
}

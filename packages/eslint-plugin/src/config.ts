import { readFileSync, statSync } from 'fs';
import { createRequire } from 'module';
import { dirname, resolve } from 'path';

import { createJiti } from 'jiti';
import semver from 'semver';

import type { ResolvedConfig, TastyValidationConfig } from './types.js';
import { DEFAULT_IMPORT_SOURCES } from './constants.js';
import {
  findConfigFiles,
  mergeConfigs,
  parseConfigText,
  readConfigChain,
  runtimeConfigHint,
} from './tasty-source.js';
import { version as pluginVersion } from './version.js';

/** Paths, each with the time of its last change, or -1 when nothing is there. */
type FileTimes = Map<string, number>;

interface CachedConfig {
  /** The resolved config, or the error that loading it failed with. */
  result: ResolvedConfig | Error;
  touched: FileTimes;
}

const configCache = new Map<string, CachedConfig>();
const require = createRequire(import.meta.url);

function fileTime(path: string): number {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return -1;
  }
}

/**
 * Adds a path before the file is read, so an edit in the meantime is not missed.
 * Returns false when it is there already.
 */
function touch(path: string, touched: FileTimes): boolean {
  if (touched.has(path)) return false;
  touched.set(path, fileTime(path));
  // jiti leaves CommonJS and JSON files to Node, which keeps them.
  delete require.cache[path];
  return true;
}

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
export function warnOnce(message: string): void {
  if (warnings.has(message)) return;
  warnings.add(message);
  console.warn(`[@tastyle/eslint-plugin] ${message}`);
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
      `tasty: ${configPath}: 'requires' must be a semver range of @tastyle/eslint-plugin versions, such as '>=4.1.0'.`,
    );
  }
  // A snapshot of the next release still satisfies `>=` the current one.
  if (!semver.satisfies(pluginVersion, range, { includePrerelease: true })) {
    throw new Error(
      `tasty: ${configPath} requires @tastyle/eslint-plugin ${range}, but ${pluginVersion} is installed. Install a version in that range, or change the range.`,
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
    ` The known keys are ${[...KNOWN_KEYS].join(', ')}. If the config was written for a newer version, upgrade @tastyle/eslint-plugin (${pluginVersion} is installed).`;
  warnOnce(
    `${configPath}: ignoring unknown ${unknown.length === 1 ? 'key' : 'keys'} ${keys}.${hint}`,
  );
}

/** An import by a relative path, in any form. The first group is `type`. */
const RE_LOCAL_IMPORT =
  /\b(?:(?:import|export)\s*(type\s+(?!from\b))?[^'"=;]*?\bfrom|import|require)\s*\(?\s*['"](\.[^'"]*)['"]/g;

/** Adds the files that `path` imports by a relative path, and what they import. */
function touchImports(path: string, touched: FileTimes): void {
  const jiti = createJiti(path);
  for (const match of readFileSync(path, 'utf-8').matchAll(RE_LOCAL_IMPORT)) {
    const [, isType, specifier] = match;
    if (isType) continue;
    let file: string;
    try {
      file = jiti.resolve(specifier);
    } catch {
      // Creating the file changes the time of the folder it is in, which can
      // be the one that the import names.
      const missing = resolve(dirname(path), specifier);
      touch(missing, touched);
      touch(dirname(missing), touched);
      continue;
    }
    if (touch(file, touched)) touchImports(file, touched);
  }
}

function loadRawConfig(configPath: string): unknown {
  if (configPath.endsWith('.json')) {
    try {
      return JSON.parse(readFileSync(configPath, 'utf-8'));
    } catch (error) {
      throw new Error(`tasty: ${configPath}: ${(error as Error).message}`, {
        cause: error,
      });
    }
  }

  // Try jiti first — it resolves imports and TypeScript natively.
  let failure: unknown;
  try {
    const jiti = createJiti(dirname(configPath), { moduleCache: false });
    const mod = jiti(configPath) as Record<string, unknown>;
    return mod.default ?? mod;
  } catch (error) {
    failure = error;
  }

  // Fallback: text-based extraction (no import support).
  try {
    const config = parseConfigText(readFileSync(configPath, 'utf-8'));
    if (config) return config;
  } catch {
    // Why the file did not load says more.
  }
  warnOnce(
    `${configPath} does not load, so it is ignored: ${failure instanceof Error ? failure.message : failure}`,
  );
  return {};
}

/**
 * Loads a config and the chain it extends. Every file read (or expected) is
 * added to `touched`, whose times decide when the result, or a failure, is
 * stale.
 */
function loadConfigChain(
  configPath: string,
  touched: FileTimes,
): TastyValidationConfig {
  const chain = readConfigChain(configPath, {
    warn: warnOnce,
    fail: (message, path) => {
      // Watched, so creating the file clears the cached failure.
      touch(path, touched);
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
    if (touch(path, touched)) touchImports(path, touched);
    step = chain.next(loadRawConfig(path));
  }
  return step.value;
}

function toResolved(config: TastyValidationConfig): ResolvedConfig {
  return {
    tokens: config.tokens ?? [],
    units: config.units ?? [],
    functions: config.functions ?? [],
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

/** The linter adds to the message of an error, so each file gets its own. */
function configOrThrow(result: ResolvedConfig | Error): ResolvedConfig {
  if (result instanceof Error)
    throw new Error(result.message, { cause: result });
  return result;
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
    [...cached.touched].every(([path, time]) => fileTime(path) === time)
  ) {
    return configOrThrow(cached.result);
  }

  // A failure is cached too: oxlint keeps linting after a plugin error, and
  // every file would otherwise reload the chain to fail again.
  const touched: FileTimes = new Map();
  let result: ResolvedConfig | Error;
  try {
    const merged = configFiles
      .map((path) => loadConfigChain(path, touched))
      .reduce(mergeConfigs);
    result = toResolved(merged);
  } catch (error) {
    result = error instanceof Error ? error : new Error(String(error));
  }

  configCache.set(cacheKey, { result, touched });
  return configOrThrow(result);
}

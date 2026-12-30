/**
 * The configuration of a build, and the CSS that comes from it: properties,
 * tokens and global styles. The Babel plugin and the loader of
 * `withTastyZero()` share it.
 */

import * as fs from 'fs';
import * as path from 'path';

import type { ConfigTokens, KeyframesSteps, Styles } from '@tastyle/core';
import {
  createPropertyGraph,
  DEFAULT_ZERO_NAME_PREFIX,
  formatAtRules,
  formatPropertyTypes,
} from '@tastyle/core/internal/build';

import type { TastyZeroBabelOptions } from './babel';
import type { TastyZeroConfig } from './babel-types';
import { configuredStyles, configureZero, resetZeroConfig } from './config';
import { clearRequireCacheTree, loadConfigFile } from './config-file';
import { CSSWriter } from './css-writer';
import {
  extractKeyframesFromStyles,
  extractSelectorCSS,
  renderSelectorCSS,
  setExtractorNamePrefix,
} from './extractor';
import { writerCache } from './writer-cache';
import type { WriterCacheEntry } from './writer-cache';

/**
 * The options of the Babel plugin, with what `withTastyZero()` adds. Its
 * bundlers transform files in several processes and keep the results between
 * builds. No process knows the CSS of all modules, so each module imports its
 * own.
 */
export interface BuildOptions extends TastyZeroBabelOptions {
  /**
   * Path of the CSS file to import, as it is for the CSS of the configuration,
   * and with the CSS of the module in the query. Its loader is `next-css.ts`.
   * The plugin then writes no file, and `output` only names the build.
   */
  cssFile?: string;
}

/**
 * The files that the configuration of a build depends on. Like `output`, a
 * relative path starts at the working directory.
 */
export function getConfigDeps(options: BuildOptions): string[] {
  return [
    ...(options.configFile ? [options.configFile] : []),
    ...(options.configDeps || []),
  ].map((file) => path.resolve(file));
}

function mtime(filePath: string): number | null {
  try {
    return fs.statSync(filePath).mtimeMs;
  } catch {
    return null;
  }
}

/**
 * Fingerprint for config deps — used to detect config changes
 * and invalidate the shared CSSWriter cache.
 */
export function getConfigKey(configDeps: string[]): string {
  return configDeps.map((file) => `${file}:${mtime(file)}`).join();
}

/** Stands for the `config` of options that have none. */
const NO_CONFIG = {};

function loadConfig({ config, configFile }: BuildOptions): TastyZeroConfig {
  if (config) return typeof config === 'function' ? config() : config;

  return configFile
    ? loadConfigFile<TastyZeroConfig>(path.resolve(configFile))
    : {};
}

/**
 * The content of a configuration. Bundlers can make equal options again, for
 * each file or for a second compiler, and all of them share one CSS file. So a
 * function counts by its source and the names it has, not by its identity.
 *
 * `isExact` is `false` when an equal configuration can still give other CSS:
 * nothing shows the values that a function uses from outside.
 */
function getFingerprint(config: TastyZeroConfig): {
  fingerprint: string | undefined;
  isExact: boolean;
} {
  let isExact = true;
  try {
    const fingerprint = JSON.stringify(config, (_key, value: unknown) => {
      if (typeof value !== 'function') return value;
      isExact = false;
      return [String(value), { ...value }];
    });
    return { fingerprint, isExact };
  } catch {
    // It refers to itself.
    return { fingerprint: undefined, isExact: false };
  }
}

/**
 * Look up or create the shared CSSWriter for the output path. When the
 * configuration changes, in a file (another configKey) or in the options,
 * discard the old writer and reset pipeline state so configure() can run again.
 * A configuration that is equal, but has functions, is applied again and keeps
 * the writer.
 */
export function getBuild(
  options: BuildOptions,
  configKey: string,
): WriterCacheEntry {
  const outputPath = options.output || 'tasty.css';
  const isInject = options.mode === 'inject';
  // Inject mode writes no file, so its entry is not that of an output.
  const cacheKey = isInject ? '' : path.resolve(outputPath);
  const configOption = options.config || NO_CONFIG;
  const cached = writerCache.get(cacheKey);
  const isCurrent = cached?.configKey === configKey;

  if (isCurrent && cached.configOptions.has(configOption)) return cached;

  for (const dep of getConfigDeps(options)) clearRequireCacheTree(dep);

  const resolvedConfig = loadConfig(options);
  const { fingerprint, isExact } = getFingerprint(resolvedConfig);
  const isEqual = isCurrent && cached.fingerprint === fingerprint;

  if (isEqual && isExact) {
    cached.configOptions.add(configOption);
    return cached;
  }

  const devMode = resolvedConfig.devMode ?? false;

  resetZeroConfig();

  // Default to the zero-runtime prefix ('ts') unless the user opts out.
  // Using the same `namePrefix` config entry as the runtime keeps the
  // API uniform; the different default prevents collisions when both
  // runtime and zero-runtime classes appear on the same page.
  const finalConfig: TastyZeroConfig = {
    namePrefix: DEFAULT_ZERO_NAME_PREFIX,
    ...resolvedConfig,
  };

  const config = configureZero(finalConfig);
  setExtractorNamePrefix(finalConfig.namePrefix ?? DEFAULT_ZERO_NAME_PREFIX);

  // If the functions are the same too, the file still needs the rules of the
  // other modules. If not, each module that is compiled again replaces its own.
  const shared = isEqual && !isInject ? cached : undefined;
  const writer = shared?.writer ?? new CSSWriter(outputPath, { devMode });
  const configured = configuredStyles(config);

  // Emit registered properties, configured tokens and global styles (file
  // mode only; inject mode handles injection per-file in the post hook).
  if (!isInject) {
    for (const [name, css] of configured.properties) {
      writer.add(`@property:${name}`, css);
    }
    const types = formatPropertyTypes(configured.types.values());
    if (types) writer.add('@property', types);

    const tokenCSS = extractCSSFromStyles(':root', config.normalized.tokens);
    if (tokenCSS) writer.add(':root:tokens', tokenCSS);

    for (const [selector, styles] of Object.entries(
      config.normalized.globalStyles,
    )) {
      writeGlobalStyles(writer, selector, styles, config.normalized.keyframes);
    }
  }

  const entry: WriterCacheEntry = {
    graph: createPropertyGraph(() => configured.graph),
    ...shared,
    writer,
    configKey,
    fingerprint,
    configOptions:
      shared?.configOptions.add(configOption) ?? new WeakSet([configOption]),
    config,
    configured,
  };
  writerCache.set(cacheKey, entry);
  return entry;
}

/**
 * The CSS that an import of `cssFile` stands for: the one in its query, or that
 * of the configuration.
 */
export function readImportedCSS(options: BuildOptions, query: string): string {
  if (query) return Buffer.from(query, 'base64url').toString();

  return getBuild(
    options,
    getConfigKey(getConfigDeps(options)),
  ).writer.getCSS();
}

/**
 * Extract CSS for a selector from a styles/tokens object, with the keyframes
 * it animates. Returns undefined when there are no styles or no CSS output.
 */
export function extractCSSFromStyles(
  selector: string,
  styles: Styles | ConfigTokens | null,
  globalKeyframes?: Record<string, KeyframesSteps>,
): string | undefined {
  if (!styles || Object.keys(styles).length === 0) return undefined;
  return (
    extractSelectorCSS(selector, styles as Styles, globalKeyframes) || undefined
  );
}

/**
 * The at-rules that configured global styles define. `@property` rules come
 * from `configuredStyles()`, and keyframes with the rules that animate them.
 */
export function extractAtRules(styles: Styles): string[] {
  const atRules: string[] = [];
  formatAtRules(
    styles,
    () => null,
    (_kind, _key, css) => atRules.push(css),
  );
  return atRules;
}

/**
 * Write a configured global selector's CSS, with its at-rules and the keyframes
 * it animates keyed by their CSS so selectors sharing one emit it once.
 */
function writeGlobalStyles(
  cssWriter: CSSWriter,
  selector: string,
  styles: Styles,
  globalKeyframes: Record<string, KeyframesSteps>,
): void {
  for (const css of extractAtRules(styles)) cssWriter.add(css, css);

  const { keyframes, nameMap } = extractKeyframesFromStyles(
    styles,
    globalKeyframes,
  );
  for (const kf of keyframes) {
    cssWriter.add(kf.css, kf.css);
  }

  const css = renderSelectorCSS(selector, styles, nameMap);
  if (css) cssWriter.add(`global:${selector}`, css);
}

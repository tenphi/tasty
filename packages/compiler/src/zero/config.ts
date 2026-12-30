/** Build-time configuration without the browser injector/runtime registries. */

import type { FunctionDefinition } from '@tastyle/core';
import {
  DEFAULT_PROPERTIES,
  formatConfiguredStyles,
  formatWeakRule,
  indexPropertiesByName,
  resetStyleChunks,
  applyStyleConfig,
  normalizeConfig,
  isFunctionsPolyfillEnabled,
  resetGlobalPolyfillsState,
  resetStylesGeneratedState,
  resetFunctionPolyfills,
  clearPipelineCache,
  clearParseCache,
  clearGlobalPredefinedStates,
  resetHandlers,
  validateNamePrefix,
  CUSTOM_UNITS,
  getGlobalParser,
  resetGlobalParseFunctions,
  resetGlobalPredefinedTokens,
  resetStyleWarnings,
  hasStylesGenerated,
  markStylesGeneratedState,
  runtimeConfigs,
} from '@tastyle/core/internal/build';
import type { NormalizedConfig } from '@tastyle/core/internal/build';

import type { TastyZeroConfig } from './babel-types';

export interface ResolvedZeroConfig {
  source: TastyZeroConfig;
  normalized: NormalizedConfig;
  functions: Record<string, FunctionDefinition>;
}

/**
 * Configuration set through the public `/zero` `configure()`, which the
 * programmatic extractors read for recipes and global keyframes. The Babel
 * plugin passes its configuration explicitly and leaves this unset.
 */
let activeConfig: ResolvedZeroConfig | null = null;

/**
 * The configuration the engine state currently reflects. The state is
 * process-wide, so the Babel plugin, `withTastyNext()` and `/zero`
 * `configure()` can replace one another's; each re-applies its own when this
 * is not it.
 */
let appliedConfig: ResolvedZeroConfig | null = null;

export function getActiveZeroConfig(): ResolvedZeroConfig | null {
  return activeConfig;
}

export function setActiveZeroConfig(config: ResolvedZeroConfig | null): void {
  activeConfig = config;
}

/** Resolve and apply the style-engine subset used during static extraction. */
export function configureZero(config: TastyZeroConfig): ResolvedZeroConfig {
  if (config.namePrefix !== undefined) validateNamePrefix(config.namePrefix);

  const normalized = normalizeConfig(config);
  const functions = applyStyleConfig(config, normalized);

  appliedConfig = { source: config, normalized, functions };
  return appliedConfig;
}

/**
 * Apply `config` again if another configuration replaced it since, and return
 * the configuration now applied (a fresh one when it was re-applied).
 */
export function reapplyZeroConfig(
  config: ResolvedZeroConfig,
): ResolvedZeroConfig {
  if (appliedConfig === config) return config;

  resetEngine();
  return configureZero(config.source);
}

/** Reset only state that the build-time configuration path can mutate. */
export function resetZeroConfig(): void {
  resetEngine();
  // A new configuration can have the mistakes of the old one. One that is only
  // applied again, as for each file in Vite, has given its warnings.
  resetStyleWarnings();
}

function resetEngine(): void {
  resetStylesGeneratedState();
  resetGlobalPolyfillsState();
  resetGlobalPredefinedTokens();
  resetGlobalParseFunctions();
  // State aliases and units are merged into, never replaced, so a new
  // configuration would otherwise keep the previous one's. Parsed state keys
  // are cached on the assumption that aliases do not change.
  clearGlobalPredefinedStates();
  clearParseCache();
  getGlobalParser().setUnits(CUSTOM_UNITS);
  resetFunctionPolyfills();
  resetHandlers();
  resetStyleChunks();
  clearPipelineCache();
  appliedConfig = null;
}

/**
 * Runs `compile`, and leaves the engine as it was. A dev server can render the
 * app in this process, and the app calls `configure()` only once.
 */
export function keepRuntimeConfig<T>(compile: () => T): T {
  const isLocked = hasStylesGenerated();

  try {
    return compile();
  } finally {
    resetEngine();
    for (const config of runtimeConfigs) {
      applyStyleConfig(config, normalizeConfig(config));
    }
    if (isLocked) markStylesGeneratedState();
  }
}

function functionsForExtraction(
  config: ResolvedZeroConfig,
): Record<string, FunctionDefinition> | undefined {
  return isFunctionsPolyfillEnabled() ? undefined : config.functions;
}

/**
 * The styles of a configuration and its at-rules, with the types that its tokens
 * and global styles show, as the runtime writes them with the first style. The
 * `atRules` are the ones to write besides `properties` and `types`.
 */
export function configuredStyles(config: ResolvedZeroConfig) {
  const { source, normalized } = config;
  const configured = formatConfiguredStyles(
    {
      ...normalized,
      atRules: {
        '@font-face': normalized.fontFaces,
        '@counter-style': normalized.counterStyles,
        '@function': functionsForExtraction(config),
      },
    },
    indexPropertiesByName({ ...DEFAULT_PROPERTIES, ...normalized.properties }),
    source.autoPropertyTypes !== false,
  );

  // The first rule with a name stays, as at run time.
  const atRules = new Map<string, (typeof configured.atRules)[number]>();
  for (const [kind, name, css] of configured.atRules) {
    const key = `${kind} ${name}`;
    if (kind === 'property' || atRules.has(key)) continue;
    const isWeak = kind !== 'font-face';
    atRules.set(key, [kind, name, isWeak ? formatWeakRule(css) : css]);
  }

  return { ...configured, atRules: [...atRules.values()] };
}

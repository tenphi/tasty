/**
 * What the build-time compiler (the Babel plugin, `zero` and the Next.js
 * config) needs. Not public: it can change in any release.
 *
 * It renders CSS without a page, so its graph must not reach the injector, the
 * runtime state or `computeStyles()`: `../config-state` is fine, `../config` is
 * not.
 */

export {
  categorizeStyleKeys,
  generateChunkCacheKey,
  renderStylesForChunk,
} from '../chunks';
export { resetStyleChunks } from '../chunks/style-chunk-map';
export { applyStyleConfig, normalizeConfig } from '../config-normalize';
export type { NormalizedConfig } from '../config-normalize';
export {
  hasStylesGenerated,
  isFunctionsPolyfillEnabled,
  markStylesGeneratedState,
  resetGlobalPolyfillsState,
  resetStylesGeneratedState,
  runtimeConfigs,
} from '../config-state';
export { getFunctionsKey, resetFunctionPolyfills } from '../functions';
export { applyKeyframeNames, getUsedKeyframes } from '../keyframes';
export { clearPipelineCache, renderStyles } from '../pipeline';
export { clearParseCache } from '../pipeline/parseStateKey';
export { DEFAULT_PROPERTIES } from '../properties/defaults';
export { getEffectiveDefinition, indexPropertiesByName } from '../properties';
export {
  createPropertyGraph,
  inferPropertyTypes,
} from '../properties/infer-types';
export type { PropertyGraph } from '../properties/infer-types';
export { formatConfiguredStyles } from '../ssr/configured-styles';
export type { Configured } from '../ssr/configured-styles';
export { findUnsafeCSSResource } from '../ssr/css-resources';
export { formatAtRules, formatWeakRule } from '../ssr/format-at-rules';
export { formatGlobalRules } from '../ssr/format-global-rules';
export {
  formatKeyframesCSS,
  formatKeyframesSteps,
  getAnimatedRules,
} from '../ssr/format-keyframes';
export {
  formatPropertyRule,
  formatPropertyTypes,
  hasPropertyType,
} from '../ssr/format-property';
export { formatRules } from '../ssr/format-rules';
export { clearGlobalPredefinedStates } from '../states';
export { resetHandlers } from '../styles/predefined';
export { mergeStyles } from '../utils/merge-styles';
export {
  DEFAULT_ZERO_NAME_PREFIX,
  makeClassName,
  makeKeyframeName,
  validateNamePrefix,
} from '../utils/name-prefix';
export { resolveRecipesWith } from '../utils/resolve-recipes-core';
export {
  CUSTOM_UNITS,
  getGlobalParser,
  resetGlobalParseFunctions,
  resetGlobalPredefinedTokens,
} from '../utils/styles';
export { resetStyleWarnings } from '../utils/warnings';

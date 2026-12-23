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
  isFunctionsPolyfillEnabled,
  resetGlobalPolyfillsState,
  resetStylesGeneratedState,
} from '../config-state';
export {
  extractLocalCounterStyle,
  formatCounterStyleRule,
  hasLocalCounterStyle,
} from '../counter-style';
export {
  extractLocalFontFace,
  fontFaceContentHash,
  formatFontFaceRule,
  hasLocalFontFace,
} from '../font-face';
export {
  extractLocalFunctions,
  formatFunctionRule,
  hasLocalFunctions,
  parseFunctionName,
  registerFunctionPolyfill,
  registerLocalFunctionPolyfills,
  resetFunctionPolyfills,
} from '../functions';
export {
  extractAnimationNamesFromStyles,
  extractLocalKeyframes,
  filterUsedKeyframes,
  hasLocalKeyframes,
  mergeKeyframes,
  resolveSelectorKeyframes,
} from '../keyframes';
export { clearPipelineCache, renderStyles } from '../pipeline';
export { clearParseCache } from '../pipeline/parseStateKey';
export { DEFAULT_PROPERTIES } from '../properties/defaults';
export {
  extractLocalProperties,
  getEffectiveDefinition,
  hasLocalProperties,
} from '../properties';
export { PropertyTypeResolver } from '../properties/property-type-resolver';
export { createServerStyleArtifact } from '../ssr/artifacts';
export { findUnsafeCSSResource } from '../ssr/css-resources';
export { formatGlobalRules } from '../ssr/format-global-rules';
export {
  formatKeyframesCSS,
  formatKeyframesSteps,
} from '../ssr/format-keyframes';
export { formatPropertyCSS } from '../ssr/format-property';
export { clearGlobalPredefinedStates } from '../states';
export { resetHandlers } from '../styles/predefined';
export { isDevEnv } from '../utils/is-dev-env';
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

/**
 * The public API of the engine, for apps, UI libraries and plugins.
 * `@tastyle/react` exports all of it, so this is the only list of these names.
 *
 * A name is here when the documentation describes it, or when it is a type in
 * the signature of such a name: without it, a library can't publish its own
 * types. What only another Tasty package needs is in `internal/`.
 */

// Configuration API. `getConfig()` is the one name that no guide describes: the
// command line compares its result to tell which copy of Tasty a setup changed.
export { configure, getConfig, resetConfig } from './config';
export type { TastyConfig } from './config';
export { inspectConfig } from './config-inspect';
export type { TastyConfigInspection } from './config-inspect';

// Plugins
export { okhslPlugin, okhstPlugin, createColorFunc } from './plugins';
// Types of the public `functions` config/plugin field.
export type { FunctionsConfig, ParseFunction } from './functions';
export type { TastyPlugin, TastyPluginFactory } from './plugins';
export type {
  PropHandler,
  PropHandlerDefinition,
  PropHandlerProps,
} from './prop-handlers';

// Style handlers & definitions
export { defineHandler, styleHandlers } from './styles';
export {
  BASE_STYLES,
  BLOCK_INNER_STYLES,
  BLOCK_OUTER_STYLES,
  BLOCK_STYLES,
  COLOR_STYLES,
  CONTAINER_STYLES,
  DIMENSION_STYLES,
  FLOW_STYLES,
  INNER_STYLES,
  OUTER_STYLES,
  POSITION_STYLES,
  TEXT_STYLES,
} from './styles/list';

// Pipeline
export { renderStyles, isSelector } from './pipeline';
export type {
  StyleResult,
  RenderResult,
  RenderStylesOptions,
} from './pipeline';

// Parser
export { parseColor, parseStyle } from './utils/styles';
export type {
  StyleDetails,
  StyleDetailsPart,
  ProcessedStyle,
  UnitHandler,
} from './parser/types';

// Style computation (hook-free)
export { computeStyles } from './compute-styles';
export type {
  ComputeStylesResult,
  ComputeStylesOptions,
} from './compute-styles';

// Injector
export {
  cleanup,
  counterStyle,
  createInjector,
  destroy,
  flushStyles,
  fontFace,
  func,
  gc,
  getCSSText,
  getCSSTextForNode,
  getRawCSSText,
  hasPendingStyleWrites,
  inject,
  injectGlobal,
  injectRawCSS,
  isPropertyDefined,
  keyframes,
  property,
} from './injector';
export type {
  // Only the type: `createInjector()` makes one.
  StyleInjector,
  CacheMetrics,
  CleanupStats,
  CounterStyleDescriptors,
  FontFaceDescriptors,
  FontFaceInput,
  FunctionDefinition,
  FunctionParameter,
  GCConfig,
  GCOptions,
  GlobalInjectResult,
  InjectOptions,
  InjectResult,
  KeyframesResult,
  KeyframesSteps,
  PropertyDefinition,
  PropertyOptions,
  RawCSSResult,
  StyleInjectorConfig,
} from './injector';

// Options of the style functions, such as `useKeyframes()`
export type { CounterStyleOptions } from './style-functions/counter-style';
export type { FontFaceOptions } from './style-functions/font-face';
export type { FunctionOptions } from './style-functions/function';
export type { GlobalStylesOptions } from './style-functions/global-styles';
export type { KeyframesOptions } from './style-functions/keyframes';
export type { RawCSSOptions } from './style-functions/raw-css';

// Utilities
export { filterBaseProps } from './utils/filter-base-props';
export type { PropsFilterOptions } from './utils/filter-base-props';
export type {
  CSSMap,
  ParsedColor,
  RawStyleHandler,
  ResolvedStyleValue,
  StyleHandler,
  StyleHandlerDefinition,
  StyleHandlerNames,
  StyleHandlerProps,
  StyleHandlerResult,
  StylePropValue,
  StyleValue,
  StyleValueStateMap,
} from './utils/styles';
export { modAttrs } from './utils/mod-attrs';
export { mergeStyles } from './utils/merge-styles';
export { resolveRecipes } from './utils/resolve-recipes';
export { generateTypographyTokens } from './utils/typography';
export type {
  TypographyPreset,
  TypographyTokenValue,
} from './utils/typography';

// CSS type utilities
export type { CSSProperties } from './utils/css-types';

// Debug
export { tastyDebug } from './debug';
export type {
  CacheStatus,
  ChunkBreakdown,
  CSSOptions,
  DebugChunkInfo,
  DebugOptions,
  InspectResult,
  Summary,
} from './debug';

// Framework-agnostic types
export type {
  BaseStyleProps,
  DimensionStyleProps,
  ColorStyleProps,
  OuterStyleProps,
  PositionStyleProps,
  TextStyleProps,
  BlockStyleProps,
  ContainerStyleProps,
  FlowStyleProps,
  ShortGridStyles,
  TagName,
  Mods,
  ModValue,
  Tokens,
  TokenValue,
  TastyExtensionConfig,
  TastyThemeNames,
  TastyCustomProps,
  TastyBaseStylePropNames,
  ExtraBaseStyleProps,
} from './types';

// Style types
export type {
  StylesInterface,
  Styles,
  NestedStyles,
  StylesWithoutSelectors,
  RecipeStyles,
  ConfigTokens,
  ConfigTokenValue,
  TastyNamedColors,
  TastyPresetNames,
} from './styles/types';

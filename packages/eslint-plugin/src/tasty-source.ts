/**
 * The parts of Tasty that read styles and config files, compiled into the
 * plugin from Tasty's source, so lint reads them exactly as Tasty does.
 *
 * Import them only from here. They must come from the source and not from the
 * installed `@tastyle/core`, which can be missing or of another version than
 * the plugin, and they must not touch the DOM or React.
 */

export {
  findConfigFiles,
  mergeConfigs,
  parseConfigText,
  readConfigChain,
  runtimeConfigHint,
} from '../../tastyle/bin/config-files.mjs';
export {
  COLOR_FUNCS,
  CSS_WIDE_KEYWORDS,
  POLYMORPHIC_COLOR_FUNC,
  RE_COLOR_LAYER,
  RE_NAME,
  RE_NUMBER,
  RE_RAW_UNIT,
  RE_UNIT_NUM,
  isCompound,
  readNameToken,
} from '../../core/src/parser/const.js';
export {
  RESERVED_ALIASES,
  isStateOperator,
  outlineOf,
  readParentArgument,
  stateArgument,
  stateType,
  tokenizeStateKey,
} from '../../core/src/parser/state-key.js';
export type { StateToken } from '../../core/src/parser/state-key.js';
export {
  MEDIA_TYPES,
  readStateQuery,
} from '../../core/src/parser/state-query.js';
export type { Query } from '../../core/src/parser/state-query.js';
export { readSigns, scan } from '../../core/src/parser/tokenizer.js';
export {
  clearParseCache,
  parseStateKey,
} from '../../core/src/pipeline/parseStateKey.js';
export {
  getNestedSelectors,
  isIgnoredKey,
  warnAtKey,
  warnSelectorKey,
} from '../../core/src/pipeline/sub-element-selector.js';
export {
  extractPredefinedStateRefs,
  isAliasName,
} from '../../core/src/states/index.js';
export { getStyleHandlers } from '../../core/src/styles/predefined.js';
export {
  kindOf as transitionWordKind,
  transitionName,
  transitionProperties,
} from '../../core/src/styles/transition.js';
export { getWeakerNames } from '../../core/src/styles/weaker-names.js';
export {
  isNamedColor,
  isColorKeyword,
} from '../../core/src/utils/color-math.js';
export { dropEmptyValue } from '../../core/src/utils/empty-values.js';
export {
  INHERIT_VALUE,
  isLostInherit,
  readStateMap,
} from '../../core/src/utils/read-state-map.js';
export {
  pseudoElementIndex,
  pseudoElementName,
  splitSelectorsSafely,
} from '../../core/src/utils/selector-transform.js';
export {
  DEFAULT_STATE,
  FLOOR_STATE,
  OLD_DEFAULT_STATE,
} from '../../core/src/utils/state-map.js';
export {
  normalizeDslName,
  stripComments,
  toSnakeCase,
} from '../../core/src/utils/string.js';
export { getGlobalParser } from '../../core/src/utils/styles.js';
export { setStyleWarningHandler } from '../../core/src/utils/warnings.js';
export { setWarningHandler } from '../../core/src/pipeline/warnings.js';

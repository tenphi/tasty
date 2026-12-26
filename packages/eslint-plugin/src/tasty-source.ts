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
  POLYMORPHIC_COLOR_FUNC,
  RE_COLOR_LAYER,
  RE_COLOR_NAME,
  RE_FALLBACK,
  RE_NAME,
  RE_NUMBER,
  RE_RAW_UNIT,
  RE_UNIT_NUM,
  isCompound,
  readNameToken,
} from '../../core/src/parser/const.js';
export {
  MAX_XOR_OPERANDS,
  expandDimensionShorthands,
  isMisusedReservedState,
  isStateOperator,
  readContainerArgument,
  readParentArgument,
  readStateExpression,
  stateArgument,
  stateType,
  tokenizeStateKey,
} from '../../core/src/parser/state-key.js';
export type {
  StateReader,
  StateToken,
} from '../../core/src/parser/state-key.js';
export { countOpenParens, scan } from '../../core/src/parser/tokenizer.js';
export {
  getNamedColorHex,
  isColorKeyword,
} from '../../core/src/utils/color-math.js';
export {
  DEFAULT_STATE,
  FLOOR_STATE,
  OLD_DEFAULT_STATE,
} from '../../core/src/utils/state-map.js';
export { stripComments, toSnakeCase } from '../../core/src/utils/string.js';

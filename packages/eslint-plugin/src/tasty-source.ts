/**
 * The parts of Tasty that read styles and config files, compiled into the
 * plugin from Tasty's source, so lint reads them exactly as Tasty does.
 *
 * Import them only from here. They must come from the source and not from the
 * installed `@tenphi/tasty`, which can be missing or older than the plugin, and
 * they must not touch the DOM or React.
 */

export {
  findConfigFiles,
  findProjectRoot,
  mergeConfigs,
  parseConfigText,
  readConfigChain,
  resolvePackageDir,
  runtimeConfigHint,
} from '../../../bin/config-files.mjs';
export {
  COLOR_FUNCS,
  POLYMORPHIC_COLOR_FUNC,
  RE_COLOR_LAYER,
  RE_NAME,
  RE_NUMBER,
  RE_RAW_UNIT,
  RE_UNIT_NUM,
  readNameToken,
} from '../../../src/parser/const.js';
export {
  MAX_XOR_OPERANDS,
  expandDimensionShorthands,
  findTopLevelComma,
  isMisusedFallbackKey,
  isStateOperator,
  readContainerArgument,
  readParentArgument,
  readStateExpression,
  stateArgument,
  stateType,
  tokenizeStateKey,
} from '../../../src/parser/state-key.js';
export type { StateReader, StateToken } from '../../../src/parser/state-key.js';
export { countOpenParens, scan } from '../../../src/parser/tokenizer.js';
export {
  getNamedColorHex,
  isColorKeyword,
} from '../../../src/utils/color-math.js';
export { stripComments } from '../../../src/utils/string.js';

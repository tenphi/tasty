/**
 * What `tastyle migrate` needs to read a state key, a selector and the name of a
 * style. Not public: it can change in any release.
 *
 * It must not load the style engine: the command only reads texts.
 */

export {
  readParentArgument,
  readStateExpression,
  stateArgument,
  stateType,
  tokenizeStateKey,
} from '../parser/state-key';
export { getWeakerNames } from '../styles/weaker-names';
export {
  pseudoElementIndex,
  pseudoElementName,
  splitSelectorsSafely,
} from '../utils/selector-transform';
export { dropVendorPrefix } from '../utils/string';

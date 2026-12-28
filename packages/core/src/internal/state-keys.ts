/**
 * What `tastyle migrate` needs to read a state key and a selector. Not public:
 * it can change in any release.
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
export {
  pseudoElementIndex,
  pseudoElementName,
  splitSelectorsSafely,
} from '../utils/selector-transform';

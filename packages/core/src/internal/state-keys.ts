/**
 * What `tastyle migrate` needs to read a state key. Not public: it can change
 * in any release.
 *
 * It must not load the style engine: the command only reads the text of keys.
 */

export {
  readParentArgument,
  readStateExpression,
  stateArgument,
  stateType,
  tokenizeStateKey,
} from '../parser/state-key';

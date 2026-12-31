/**
 * What `tastyStatic()` needs at run time. Not public: it can change in any
 * release.
 *
 * It ships to every page that imports `tastyStatic`, so keep it to small
 * helpers that load neither the parser nor the style engine.
 */

export { mergeStyles } from '../utils/merge-styles';
export { warnOnceInDevBuild } from '../utils/warnings';

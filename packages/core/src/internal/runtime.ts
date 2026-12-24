/**
 * What a renderer package such as `@tastyle/react` needs beyond the public
 * `@tastyle/core`. Not public: it can change in any release.
 *
 * It runs in browsers and in Server Components, so nothing in its graph may
 * import a `node:` module. `./async-storage` is a separate entry for that.
 */

export { createElementResolver } from '../component/element';
export { createExtensionResolver } from '../component/extension';
export { createSubElementResolver } from '../component/sub-element';
export type { ComponentOptions, Props } from '../component/types';
export { computeStylesWith } from '../compute-styles';
export { closeBatchWindow, openBatchWindow } from '../injector/batch';
export {
  checkRequestScope,
  createRSCCache,
  queueInlineStyles,
  takeInlineCSS,
} from '../rsc-cache';
export type { InlineStyle, RequestScope } from '../rsc-cache';
export { emitCounterStyle } from '../style-functions/counter-style';
export { emitFontFace } from '../style-functions/font-face';
export { emitFunction } from '../style-functions/function';
export { emitGlobalStyles } from '../style-functions/global-styles';
export { emitKeyframes } from '../style-functions/keyframes';
export { emitProperty } from '../style-functions/property';
export { emitRawCSS } from '../style-functions/raw-css';
export { isDevEnv } from '../utils/is-dev-env';

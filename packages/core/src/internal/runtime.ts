/**
 * What a renderer package such as `@tastyle/react` needs beyond the public
 * `@tastyle/core`. Not public: it can change in any release.
 *
 * It runs in browsers and in Server Components, so nothing in its graph may
 * import a `node:` module. `./async-storage` is a separate entry for that.
 */

export { computeStylesWith } from '../compute-styles';
export { getGlobalInjector, isFunctionsPolyfillEnabled } from '../config';
export { formatCounterStyleRule } from '../counter-style';
export { fontFaceContentHash, formatFontFaceRule } from '../font-face';
export {
  formatFunctionRule,
  parseFunctionName,
  registerFunctionPolyfill,
} from '../functions';
export { closeBatchWindow, openBatchWindow } from '../injector/batch';
export { resolveSelectorKeyframes } from '../keyframes';
export { propHandlerRegistry } from '../prop-handlers';
export {
  checkRequestScope,
  createRSCCache,
  getStyleTarget,
  pushRSCCSS,
  queueRSCCSS,
} from '../rsc-cache';
export type { GetInlineCache } from '../rsc-cache';
export {
  collectAutoInferredProperties,
  collectAutoInferredPropertiesRSC,
} from '../ssr/collect-auto-properties';
export { formatGlobalRules } from '../ssr/format-global-rules';
export { formatKeyframesCSS } from '../ssr/format-keyframes';
export { formatPropertyCSS } from '../ssr/format-property';
export { baseStylePropsRegistry } from '../styles/base-props';
export { createClientState } from '../utils/client-state';
export { depsEqual } from '../utils/deps-equal';
export { hasKeys } from '../utils/has-keys';
export { hashString } from '../utils/hash';
export { makeCounterStyleName, makeKeyframeName } from '../utils/name-prefix';

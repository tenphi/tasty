import { getGlobalInjector, isFunctionsPolyfillEnabled } from '../config';
import {
  formatFunctionRule,
  parseFunctionName,
  registerFunctionPolyfill,
} from '../functions';
import type { FunctionDefinition } from '../injector/types';
import { getStyleTarget, pushRSCCSS } from '../rsc-cache';
import type { GetInlineCache } from '../rsc-cache';
import { warnOnceInDevBuild } from '../utils/warnings';

export interface FunctionOptions {
  /** Shadow root or document to inject into. */
  root?: Document | ShadowRoot;
}

/**
 * `useFunction()` without a framework: writes the `@function` rule to the
 * collector of a server render, to the inline cache or to the page.
 *
 * @param getInlineCache - Returns the cache of the current request
 */
export function emitFunction(
  name: string,
  definition: FunctionDefinition,
  options?: FunctionOptions,
  getInlineCache?: GetInlineCache,
): void {
  if (!name) {
    warnOnceInDevBuild(
      'function-name',
      'useFunction: function name is required',
    );
    return;
  }

  // @function polyfill: register an inline closure so call sites are expanded
  // into plain CSS by the parser. No native @function rule is emitted.
  if (isFunctionsPolyfillEnabled()) {
    registerFunctionPolyfill(name, definition);
    return;
  }

  const target = getStyleTarget(getInlineCache);

  if (target.mode === 'ssr') {
    target.collector.collectInternals();

    const css = formatFunctionRule(name, definition);
    if (css) {
      target.collector.collectFunction(parseFunctionName(name), css);
    }
    return;
  }

  if (target.mode === 'rsc') {
    const css = formatFunctionRule(name, definition);
    if (css) {
      pushRSCCSS(target.cache, `__func:${parseFunctionName(name)}`, css);
    }
    return;
  }

  getGlobalInjector().func(name, definition, { root: options?.root });
}

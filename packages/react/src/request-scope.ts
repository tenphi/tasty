/**
 * How core finds the request that React renders now, and `computeStyles()`
 * bound to it.
 *
 * React code takes `computeStyles()` from here, not from `@tastyle/core`. The
 * one in core knows no request: in Server Components it repeats CSS and leaves
 * out what the style functions added before it, and in a client component it
 * misses the collector of `TastyRegistry`.
 */

import { cache } from 'react';

import type {
  ComputeStylesOptions,
  ComputeStylesResult,
  Styles,
} from '@tastyle/core';
import {
  computeStylesWith,
  createRSCCache,
  takeInlineCSS,
} from '@tastyle/core/internal/runtime';
import type { RequestScope } from '@tastyle/core/internal/runtime';

import { getRegistryCollector } from './ssr/context';

/**
 * React keeps the result for one request, in Server Components only. Anywhere
 * else each call makes a new cache.
 */
const getInlineCache = cache(createRSCCache);

export const requestScope: RequestScope = {
  getInlineCache,
  getCollector: getRegistryCollector,
};

/**
 * Computes the class names of a styles object. It is not a hook, so it works
 * anywhere: in components, in Server Components and in code without React.
 *
 * The CSS goes to the page, or to the collector of a server render. With
 * neither, as in a Server Component, it comes back as `css`, and the caller puts
 * it in a `<style>` tag. A request gets each rule once.
 *
 * @param styles - Tasty styles object (or undefined for no styles)
 * @param options - The collector, the root to write to
 */
export function computeStyles(
  styles: Styles | undefined,
  options?: ComputeStylesOptions,
): ComputeStylesResult {
  const result = computeStylesWith(styles, options, requestScope);
  if (!result.inlineStyles) return result;

  return {
    className: result.className,
    css: takeInlineCSS(result.inlineStyles, requestScope),
  };
}

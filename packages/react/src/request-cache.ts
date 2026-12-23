/**
 * The cache that Server Components share during one request, and
 * `computeStyles()` bound to it.
 *
 * React code takes `computeStyles()` from here, not from `@tastyle/core`. The
 * one in core has a new cache for each call, so in Server Components it repeats
 * CSS and leaves out what the style functions added before it.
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
} from '@tastyle/core/internal/runtime';
import type { GetInlineCache } from '@tastyle/core/internal/runtime';

/**
 * React keeps the result for one request, in Server Components only. Anywhere
 * else each call makes a new cache.
 */
export const getRSCCache: GetInlineCache = cache(createRSCCache);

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
  return computeStylesWith(styles, options, getRSCCache);
}

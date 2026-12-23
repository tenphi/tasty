/**
 * The cache that Server Components share during one request, and
 * `computeStyles()` bound to it.
 *
 * React code takes `computeStyles()` from here, not from `@tastyle/core`. The
 * one in core has a new cache for each call, so in Server Components it repeats
 * CSS and leaves out what the style functions added before it.
 */

// A default import also loads on React 18, which has no named `cache` export.
import React from 'react';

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
 * React 18 has no `cache`. Its client and its server rendering with a collector
 * do not use this cache, and anything else must get a new one for each call: one
 * global cache would live across requests.
 */
export const getRSCCache: GetInlineCache =
  typeof React.cache === 'function'
    ? React.cache(createRSCCache)
    : createRSCCache;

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

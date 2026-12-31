import type { Styles } from '@tastyle/core';
import { mergeStyles, warnOnceInDevBuild } from '@tastyle/core/internal/utils';

import type { StaticStyle } from './types';
import { createStaticStyle, isStaticStyle } from './types';

/**
 * Generate styles and return a StaticStyle object.
 * The object has `className`, `styles`, and `toString()`.
 *
 * @example
 * ```typescript
 * const button = tastyStatic({
 *   fill: '#blue',
 *   padding: '2x',
 * });
 * // After build: { className: 'tsd27c8481 tsa481701f', styles: {...}, toString() }
 *
 * <div className={button.className} />
 * ```
 */
export function tastyStatic(styles: Styles): StaticStyle;

/**
 * Extend an existing StaticStyle with additional styles.
 * Uses mergeStyles() internally for proper nested selector handling.
 *
 * @example
 * ```typescript
 * const button = tastyStatic({ fill: '#blue' });
 * const primary = tastyStatic(button, { fill: '#purple' });
 * // After build: { className: 'tsa903d61e', styles: {...merged...}, toString() }
 * ```
 */
export function tastyStatic(base: StaticStyle, styles: Styles): StaticStyle;

/**
 * Generate styles for a specific CSS selector.
 * The call is completely removed after build transformation.
 *
 * @example
 * ```typescript
 * tastyStatic('.heading', { preset: 'h1', color: '#primary' });
 * // After build: (removed)
 * ```
 */
export function tastyStatic(selector: string, styles: Styles): void;

/**
 * Build-time only function for zero-runtime static site generation.
 *
 * This function is transformed by the Babel plugin:
 * - `tastyStatic(styles)` → StaticStyle object with className
 * - `tastyStatic(base, styles)` → StaticStyle object with merged styles
 * - `tastyStatic(selector, styles)` → removed entirely
 *
 * The plugin does this in development and in production. This body runs only in
 * a file that the plugin did not compile: it warns and returns a placeholder.
 */
export function tastyStatic(
  stylesOrBaseOrSelector: Styles | StaticStyle | string,
  styles?: Styles,
): StaticStyle | void {
  // The plugin replaces every call that it compiles, so this runs for the ones
  // it missed.
  warnOnceInDevBuild(
    'tasty-static-runtime',
    'tastyStatic() was called at runtime, so its styles have no CSS. Nothing ' +
      'compiled this file: add tastyVite() to a Vite config, withTastyZero() ' +
      'to a Next.js config, or @tastyle/compiler/babel-plugin to a Babel config.',
  );

  if (typeof stylesOrBaseOrSelector === 'string') return;

  // An extension keeps its merged styles, but there is no class for them.
  return createStaticStyle(
    '__TASTY_STATIC_NOT_TRANSFORMED__',
    isStaticStyle(stylesOrBaseOrSelector)
      ? mergeStyles(stylesOrBaseOrSelector.styles, styles || {})
      : stylesOrBaseOrSelector,
  );
}

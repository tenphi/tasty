/**
 * Build-time only module for zero-runtime static site generation.
 *
 * Usage:
 * ```typescript
 * import { tastyStatic } from '@tastyle/compiler/static';
 *
 * // Returns StaticStyle object (className + styles + toString)
 * const button = tastyStatic({
 *   fill: '#blue',
 *   padding: '2x',
 * });
 *
 * // Extend existing styles
 * const primaryButton = tastyStatic(button, {
 *   fill: '#purple',
 * });
 *
 * // Global styles (removed at build time)
 * tastyStatic('.heading', { preset: 'h1' });
 *
 * // Usage in JSX
 * <div className={button} />           // toString() coercion
 * <div className={button.className} /> // Explicit
 * ```
 *
 * Requires the Babel plugin to be configured:
 * ```javascript
 * // babel.config.js
 * plugins: [
 *   ['@tastyle/compiler/babel-plugin', { output: 'public/tasty.css' }]
 * ]
 * ```
 */

// The Babel plugin removes the import of this entry, so nothing else that runs
// can come from here.
export { tastyStatic } from './tastyStatic';
export type { StaticStyle } from './types';
export type { Styles } from '@tastyle/core';

/**
 * Tasty Plugins
 *
 * This module exports official tasty plugins that extend the style system.
 *
 * @example
 * ```ts
 * import { configure } from '@tastyle/core';
 * import { okhslPlugin } from '@tastyle/core';
 *
 * configure({
 *   plugins: [okhslPlugin()],
 * });
 * ```
 */

// Types
export type { TastyPlugin, TastyPluginFactory } from './types';

// Plugins
export { okhslPlugin, okhslFunction } from './okhsl-plugin';
export { okhstPlugin, okhstFunction } from './okhst-plugin';
export { createColorFunc } from './color-func';

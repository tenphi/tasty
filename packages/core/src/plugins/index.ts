/**
 * Tasty Plugins
 *
 * This module exports official tasty plugins that extend the style system.
 *
 * @example
 * ```ts
 * import { configure } from '@tastyle/react';
 * import { okhslPlugin } from '@tastyle/react';
 *
 * configure({
 *   plugins: [okhslPlugin()],
 * });
 * ```
 */

// Types
export type { TastyPlugin, TastyPluginFactory } from './types';

// Plugins
export { okhslPlugin } from './okhsl-plugin';
export { okhstPlugin } from './okhst-plugin';
export { createColorFunc } from './color-func';

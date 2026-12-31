/**
 * The plugin types, the color functions of Tasty as plugins, and the helper to
 * make another one.
 */

// Types
export type { TastyPlugin, TastyPluginFactory } from './types';

// Plugins
export { okhslPlugin } from './okhsl-plugin';
export { okhstPlugin } from './okhst-plugin';
export { createColorFunc } from './color-func';

/**
 * OKHST Plugin for Tasty
 *
 * Converts OKHST color syntax to RGB notation.
 * OKHST is OKHSL with the lightness axis replaced by a contrast-uniform tone axis.
 * Supports angle units: deg, turn, rad, or unitless (degrees).
 *
 * Examples:
 *   okhst(240.5 50% 50%)
 *   okhst(240.5deg 50% 50%)
 *   okhst(0.25turn 50% 50%)
 *   okhst(1.57rad 50% 50%)
 */

import { okhstToSrgb } from '../utils/color-math';

import { createColorFunc } from './color-func';

import type { TastyPlugin, TastyPluginFactory } from './types';

/**
 * The okhst function handler for tasty parser.
 * Receives parsed style groups and returns an RGB color string.
 */
const okhstFunction = createColorFunc('okhst', okhstToSrgb, 'H S T');

/**
 * The `okhst()` color function as a plugin. You rarely need it: Tasty has this
 * function already, so `fill: 'okhst(240 50% 50%)'` works without a plugin.
 */
export const okhstPlugin: TastyPluginFactory = (): TastyPlugin => ({
  name: 'okhst',
  functions: {
    okhst: okhstFunction,
  },
});

export { okhstFunction };

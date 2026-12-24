/** The default state: applies when no other state of the map does. */
export const DEFAULT_STATE = '';

/** The fallback floor: always applies, under every other state of the map. */
export const FLOOR_STATE = '_';

/**
 * Whether a state map has a default state. An override with one replaces the
 * map below it, and an override without one extends it.
 */
export function hasDefaultState(map: object): boolean {
  return DEFAULT_STATE in map;
}

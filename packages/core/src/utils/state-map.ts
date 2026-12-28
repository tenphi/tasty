/** The default state: applies when no other state of the map does. */
export const DEFAULT_STATE = '_';

/** The fallback floor: always applies, under every other state of the map. */
export const FLOOR_STATE = '__';

/** The default state of Tasty 3. In a map that has it, `_` is the floor. */
export const OLD_DEFAULT_STATE = '';

/**
 * Whether a state map has a default state. An override with one replaces the
 * map below it, and an override without one extends it.
 */
export function hasDefaultState(map: Record<string, unknown>): boolean {
  const key = OLD_DEFAULT_STATE in map ? OLD_DEFAULT_STATE : DEFAULT_STATE;
  return map[key] !== undefined;
}

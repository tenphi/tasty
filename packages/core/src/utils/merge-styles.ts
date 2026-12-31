import type { Styles } from '../styles/types';

import { hasKeys } from './has-keys';
import { isSelector } from './is-selector';
import {
  dropStates,
  INHERIT_VALUE,
  isLostInherit,
  isStateMap,
  readStateMap,
} from './read-state-map';
import { DEFAULT_STATE, hasDefaultState } from './state-map';

type StateMap = Record<string, unknown>;

/** Styles that only remove: a `null` for each style, sub-element or state. */
interface Removals {
  [key: string]: Removals | null;
}

/**
 * What merged styles remove from the styles that they go over later. Their own
 * keys can't say it: `{ border: null }` over `{ padding: '1x' }` is a padding.
 *
 * On `globalThis`, because the merges of one element can run in two copies of
 * this file. In Next.js, Server Components have their own copy, and a prop
 * handler that the other one configured merges styles for them too.
 */
const removalsOf = ((globalThis as Record<string, unknown>)[
  '__tastyle_removals__'
] ??= new WeakMap()) as WeakMap<object, Removals>;

/** Those of the merge that runs, at the level that it is at. */
let removals: Removals | null | undefined;

function removeBelow(key: string, inside: Removals | null = null): void {
  // What is removed as a whole has nothing left inside.
  if (removals?.[key] !== null) removals = { ...removals, [key]: inside };
}

/**
 * Whether styles that merge in later, below this map, can show through it: those
 * of a wrapped component, or a recipe. `@keyframes` and the like have no states.
 */
function isOpen(map: StateMap, styleName: string): boolean {
  return !hasDefaultState(map) && styleName[0] !== '@';
}

/**
 * The map without each `null` that has no state left to remove. That of the
 * default state stays: it is what makes the map replace the one below.
 */
function dropSpentNulls(map: StateMap, styleName: string): StateMap {
  return isOpen(map, styleName)
    ? map
    : dropStates(map, (value, key) => value === null && key !== DEFAULT_STATE);
}

/**
 * A value as a state map. Empty when there is nothing to extend or inherit.
 * `false` is a value: it keeps out what is below, such as a recipe.
 */
function toStateMap(value: unknown, styleName: string): StateMap {
  if (isStateMap(value)) {
    return dropSpentNulls(readStateMap(value, styleName), styleName);
  }
  return value == null ? {} : { [DEFAULT_STATE]: value };
}

/**
 * Lays a state map over the value of the parent.
 *
 * With the default state `_`, the map replaces the parent's. Without it, the
 * parent's states stay in their order, and the new ones come after them. In
 * both:
 * - `'@inherit'` takes the parent's value, and puts the state where it stands;
 * - `null` removes the state;
 * - `false` is a value: nothing applies in this state.
 */
function resolveStateMap(
  parentValue: unknown,
  childValue: StateMap,
  styleName: string,
): StateMap {
  const parentMap = toStateMap(parentValue, styleName);
  const childMap = readStateMap(childValue, styleName);
  const isParentOpen = isOpen(parentMap, styleName);
  // A state that both maps have keeps the place that the parent gives it.
  const result: StateMap = hasDefaultState(childMap) ? {} : { ...parentMap };

  for (const key of Object.keys(childMap)) {
    const before = parentMap[key];
    let value = childMap[key];
    let isMoved = before === null || before === INHERIT_VALUE;

    if (value === INHERIT_VALUE) {
      // In an open map, a state that isn't there can be in the styles below.
      if (before === (isParentOpen ? null : undefined)) {
        isLostInherit(value, styleName, key);
        continue;
      }
      if (before !== undefined) value = before;
      isMoved = value !== INHERIT_VALUE;
      delete result[key];
    } else if (before === null) {
      // A `null` is no state, so the value gets its own place.
      delete result[key];
    }
    result[key] = value;

    // The state below can have another place, so it has to go first.
    if (isMoved && isParentOpen) {
      removeBelow(styleName, { ...removals?.[styleName], [key]: null });
    }
  }

  return dropSpentNulls(result, styleName);
}

/** Lays the styles of a sub-element over those of the parent. */
function mergeSubElement(
  parent: unknown,
  child: Record<string, unknown>,
  name: string,
): Record<string, unknown> {
  const outer = removals;
  // The parent can be merged styles itself: `{ Title: mergeStyles(…) }`.
  removals = outer?.[name] ?? removalsOf.get(parent as object);
  const merged = layOver(isStateMap(parent) ? parent : {}, child);
  const inside = removals;
  removals = outer;
  if (inside) {
    removeBelow(name, inside);
    // A recipe of the sub-element goes under it later.
    removalsOf.set(merged, inside);
  }

  return merged;
}

/** For a style, `false` is a value. */
function isRemoval(value: unknown, isSubElement: boolean): boolean {
  return value === null || (isSubElement && value === false);
}

/** Lays one styles object over another, and does the same inside of them. */
function mergeLevel(
  parent: Record<string, unknown>,
  child: Record<string, unknown>,
): Record<string, unknown> {
  const merged = { ...parent };

  for (const key of Object.keys(child)) {
    const value = child[key];
    const before = parent[key];
    const isSubElement = isSelector(key);

    if (isRemoval(value, isSubElement)) {
      removeBelow(key);
      delete merged[key];
    } else if (isStateMap(value)) {
      if (isRemoval(before, isSubElement)) removeBelow(key);
      merged[key] = (isSubElement ? mergeSubElement : resolveStateMap)(
        before,
        value,
        key,
      );
    } else if (value !== undefined) {
      merged[key] = value;
    }
  }

  return merged;
}

/** `mergeLevel()` for styles that can be merged ones: what they remove goes first. */
function layOver(
  parent: Record<string, unknown>,
  child: Record<string, unknown>,
): Record<string, unknown> {
  const removed = removalsOf.get(child);
  return mergeLevel(removed ? mergeLevel(parent, removed) : parent, child);
}

/**
 * Merges styles objects into a new one, each over the ones before it, as
 * `tasty(Base, { styles })` lays its styles over those of `Base`.
 *
 * What a `null` removes stays removed when the result goes over other styles
 * later: as the `styles` of a component, or in another `mergeStyles()`. Only the
 * returned object remembers it. A copy forgets it: `{ ...styles }`, JSON, or a
 * prop from a Server Component to a Client Component.
 *
 * Don't change the returned object: Tasty keeps the class names of a styles
 * object that it has seen.
 */
export function mergeStyles(...objects: (Styles | undefined | null)[]): Styles {
  const [first, ...rest] = objects;
  // A getter in the styles can call this in the middle of another merge.
  const outer = removals;
  removals = removalsOf.get(first as object);

  let styles: Record<string, unknown> = { ...first };
  for (const object of rest) {
    if (object) styles = layOver(styles, object);
  }

  if (removals) removalsOf.set(styles, removals);
  removals = outer;
  return styles as Styles;
}

/**
 * Lets `own`, which has the values of some of `styles`, go over a recipe: a
 * state that `styles` removes or moves, it removes or moves in the recipe too.
 * A style that it removes as a whole stays, because a recipe is no parent.
 */
export function keepRemovedStates(styles: Styles, own: Styles): void {
  const removed = removalsOf.get(styles);
  if (!removed) return;

  const states: Removals = {};
  for (const key of Object.keys(own)) {
    if (removed[key]) states[key] = removed[key];
  }
  removalsOf.set(own, states);
}

/** Whether these styles change what is below them. */
export function hasOverrides(styles: Styles): boolean {
  return hasKeys(styles) || removalsOf.has(styles);
}

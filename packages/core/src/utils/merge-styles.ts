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

/**
 * Set when a merge drops what a value says about the styles below: a `null`
 * that removes one, or an `'@inherit'` that moves a state.
 */
let isLossy = false;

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
  if (parentValue === null) isLossy = true;
  const parentMap = toStateMap(parentValue, styleName);
  const childMap = readStateMap(childValue, styleName);
  // A state that both maps have keeps the place that the parent gives it.
  const result: StateMap = hasDefaultState(childMap) ? {} : { ...parentMap };

  for (const key of Object.keys(childMap)) {
    const value = childMap[key];
    if (value !== INHERIT_VALUE) {
      // What this replaces can remove or move the state below.
      const replaced = result[key];
      if (replaced === null || replaced === INHERIT_VALUE) isLossy = true;
      result[key] = value;
    } else if (key in parentMap) {
      isLossy = true;
      delete result[key];
      result[key] = parentMap[key];
    } else if (isOpen(parentMap, styleName)) {
      // The state can be in the styles below the parent.
      result[key] = value;
    } else {
      isLostInherit(value, styleName, key);
    }
  }

  return dropSpentNulls(result, styleName);
}

/**
 * What a style is after `child` was laid over `parent`. `undefined` means that
 * the style is not there.
 */
function mergeValue(
  parent: unknown,
  child: unknown,
  styleName: string,
): unknown {
  if (child === undefined) return parent;
  if (child === null) {
    isLossy = true;
    return undefined;
  }
  return isStateMap(child) ? resolveStateMap(parent, child, styleName) : child;
}

/** `mergeValue()` for the styles of a sub-element. */
function mergeSubElement(parent: unknown, child: unknown): unknown {
  if (child === undefined) return parent;
  if (child === null || child === false) {
    isLossy = true;
    return undefined;
  }
  if (!isStateMap(child)) return child;
  if (isStateMap(parent)) return mergeLevel(parent, child);
  if (parent !== undefined) isLossy = true;
  return mergeLevel({}, child);
}

/** Lays one styles object over another, and does the same inside of them. */
function mergeLevel(
  parent: Record<string, unknown>,
  child: Record<string, unknown>,
): Record<string, unknown> {
  const merged = { ...parent };

  for (const key of Object.keys(child)) {
    const value = isSelector(key)
      ? mergeSubElement(parent[key], child[key])
      : mergeValue(parent[key], child[key], key);

    if (value === undefined) delete merged[key];
    else merged[key] = value;
  }

  return merged;
}

type Layers = (Styles | undefined | null)[];

/**
 * What the overrides from `mergeOverrides()` were merged from, when the merge
 * was lossy. These layers go over the styles below, and not the merged object.
 */
const layersOf = new WeakMap<object, Layers>();

function layOver(
  styles: Record<string, unknown>,
  layers: Layers,
): Record<string, unknown> {
  for (const layer of layers) {
    if (!layer) continue;
    const inner = layersOf.get(layer);
    styles = inner ? layOver(styles, inner) : mergeLevel(styles, layer);
  }
  return styles;
}

export function mergeStyles(...objects: Layers): Styles {
  const [first, ...rest] = objects;
  return layOver({ ...first }, rest) as Styles;
}

/** `mergeStyles()` for styles that a component passes on to the one it wraps. */
export function mergeOverrides(...objects: Layers): Styles {
  // The first object is copied. What is lost in the others gets lost again.
  isLossy = layersOf.has(objects[0] as object);
  const styles = mergeStyles(...objects);
  if (isLossy) layersOf.set(styles, objects);
  return styles;
}

/** Whether these styles change what is below them. */
export function hasOverrides(styles: Styles): boolean {
  return hasKeys(styles) || layersOf.has(styles);
}

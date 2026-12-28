import type { Styles } from '../styles/types';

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

/** A value as a state map. Empty when there is nothing to extend or inherit. */
function toStateMap(value: unknown, styleName: string): StateMap {
  if (isStateMap(value)) {
    return dropSpentNulls(readStateMap(value, styleName), styleName);
  }
  return value == null || value === false ? {} : { [DEFAULT_STATE]: value };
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
  const result: StateMap = {};

  if (!hasDefaultState(childMap)) {
    const childKeys = new Set(Object.keys(childMap));
    for (const key of Object.keys(parentMap)) {
      if (!childKeys.has(key)) result[key] = parentMap[key];
      else if (childMap[key] !== INHERIT_VALUE) result[key] = childMap[key];
    }
  }

  for (const key of Object.keys(childMap)) {
    const value = childMap[key];
    if (value !== INHERIT_VALUE) {
      result[key] = value;
    } else if (key in parentMap) {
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
  if (child === null) return undefined;
  return isStateMap(child) ? resolveStateMap(parent, child, styleName) : child;
}

/** `mergeValue()` for the styles of a sub-element. */
function mergeSubElement(parent: unknown, child: unknown): unknown {
  if (child === undefined) return parent;
  if (child === null || child === false) return undefined;
  return isStateMap(child)
    ? mergeLevel(isStateMap(parent) ? parent : {}, child)
    : child;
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

export function mergeStyles(...objects: (Styles | undefined | null)[]): Styles {
  let styles: Record<string, unknown> = { ...objects[0] };

  for (let i = 1; i < objects.length; i++) {
    const child = objects[i];
    if (child) styles = mergeLevel(styles, child as Record<string, unknown>);
  }

  return styles as Styles;
}

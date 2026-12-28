import type { Styles, StylesWithoutSelectors } from '../styles/types';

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
 * Merge sub-element properties with state map / null / undefined support.
 */
function mergeSubElementStyles(
  parentSub: StylesWithoutSelectors | undefined,
  childSub: StylesWithoutSelectors,
): StylesWithoutSelectors {
  const parent = parentSub as Record<string, unknown> | undefined;
  const child = childSub as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...parent, ...child };

  for (const key of Object.keys(child)) {
    const val = child[key];

    if (val === undefined) {
      if (parent && key in parent) {
        merged[key] = parent[key];
      }
    } else if (val === null) {
      delete merged[key];
    } else if (isStateMap(val)) {
      merged[key] = isSelector(key)
        ? mergeSubElementStyles(
            parent?.[key] as StylesWithoutSelectors | undefined,
            val as StylesWithoutSelectors,
          )
        : resolveStateMap(parent?.[key], val, key);
    }
  }

  return merged as StylesWithoutSelectors;
}

export function mergeStyles(...objects: (Styles | undefined | null)[]): Styles {
  let styles: Styles = objects[0] ? { ...objects[0] } : {};
  let pos = 1;

  while (pos in objects) {
    const selectorKeys = Object.keys(styles).filter(
      (key) => isSelector(key) && styles[key],
    );
    const newStyles = objects[pos];

    if (newStyles) {
      const resultStyles = { ...styles, ...newStyles };

      // Collect all selector keys from both parent and child
      const newSelectorKeys = Object.keys(newStyles).filter(isSelector);
      const allSelectorKeys = new Set([...selectorKeys, ...newSelectorKeys]);

      for (const key of allSelectorKeys) {
        const newValue = newStyles?.[key];

        if (newValue === false || newValue === null) {
          delete resultStyles[key];
        } else if (newValue === undefined) {
          resultStyles[key] = styles[key];
        } else if (newValue) {
          resultStyles[key] = mergeSubElementStyles(
            styles[key] as StylesWithoutSelectors,
            newValue as StylesWithoutSelectors,
          );
        }
      }

      // Handle non-selector properties: state maps, null, undefined
      for (const key of Object.keys(newStyles)) {
        if (isSelector(key)) continue;

        const newValue = newStyles[key];

        if (newValue === undefined) {
          if (key in styles) {
            resultStyles[key] = styles[key];
          } else {
            delete resultStyles[key];
          }
        } else if (newValue === null) {
          delete resultStyles[key];
        } else if (isStateMap(newValue)) {
          (resultStyles as Record<string, unknown>)[key] = resolveStateMap(
            styles[key],
            newValue as Record<string, unknown>,
            key,
          );
        }
      }

      styles = resultStyles;
    }

    pos++;
  }

  return styles;
}

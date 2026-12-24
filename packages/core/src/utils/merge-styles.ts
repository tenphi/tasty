import type { Styles, StylesWithoutSelectors } from '../styles/types';

import { isSelector } from './is-selector';
import { readStateMap } from './read-state-map';
import { DEFAULT_STATE } from './state-map';
import { warnOnceDev } from './warnings';

const INHERIT_VALUE = '@inherit';

function warnMissingInherit(key: string): void {
  warnOnceDev(
    `inherit:${key}`,
    `@inherit used for state '${key}' that does not exist in the parent style map. Entry skipped.`,
  );
}

/**
 * Check if a value is a state map (object, not array).
 */
function isStateMap(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Normalize a parent value to a state map.
 * - Already a state map → return with the keys of Tasty 4
 * - Non-null, non-false primitive → wrap as `{ _: value }`
 * - null / undefined / false → return null (no parent to merge with)
 */
function normalizeToStateMap(
  value: unknown,
  styleName: string,
): Record<string, unknown> | null {
  if (isStateMap(value)) return readStateMap(value, styleName);
  if (value != null && value !== false) return { [DEFAULT_STATE]: value };
  return null;
}

/**
 * Resolve a child state map against a parent value.
 *
 * Mode is determined by whether the child contains a `_` (default) key:
 * - No `_` → extend mode: parent entries preserved, child adds/overrides/repositions
 * - Has `_` → replace mode: child defines everything, `@inherit` cherry-picks from parent
 *
 * In both modes:
 * - `@inherit` value → resolve from parent state map
 * - `null` value → remove this state from the result
 * - `false` value → tombstone, persists through all layers, blocks recipe
 */
function resolveStateMap(
  parentValue: unknown,
  childValue: Record<string, unknown>,
  styleName: string,
): Record<string, unknown> {
  const parentMap = normalizeToStateMap(parentValue, styleName);
  const childMap = readStateMap(childValue, styleName);

  if (!parentMap) {
    // No parent to merge with — strip nulls and @inherit, return child entries
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(childMap)) {
      const val = childMap[key];
      if (val === null || val === INHERIT_VALUE) continue;
      result[key] = val;
    }
    return result;
  }

  return DEFAULT_STATE in childMap
    ? resolveReplaceMode(parentMap, childMap)
    : resolveExtendMode(parentMap, childMap);
}

/**
 * Extend mode: parent entries are preserved, child entries add/override/reposition.
 */
function resolveExtendMode(
  parentMap: Record<string, unknown>,
  childMap: Record<string, unknown>,
): Record<string, unknown> {
  // 1. Parent entries in order (skip removed, skip repositioned, apply overrides)
  const result: Record<string, unknown> = {};
  const childKeys = Object.keys(childMap);
  const childKeySet = new Set(childKeys);
  for (const key of Object.keys(parentMap)) {
    if (!childKeySet.has(key)) {
      result[key] = parentMap[key];
      continue;
    }
    const childValue = childMap[key];
    if (childValue === null || childValue === INHERIT_VALUE) continue;
    result[key] = childValue;
  }

  // 2. Append new + repositioned entries in child declaration order
  for (const key of childKeys) {
    const value = childMap[key];
    if (value === INHERIT_VALUE) {
      if (key in parentMap) {
        result[key] = parentMap[key];
      } else warnMissingInherit(key);
    } else if (value !== null && !(key in parentMap)) {
      result[key] = value;
    }
  }

  return result;
}

/**
 * Replace mode: child entries define the result, `@inherit` pulls from parent.
 */
function resolveReplaceMode(
  parentMap: Record<string, unknown>,
  childMap: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const key of Object.keys(childMap)) {
    const val = childMap[key];
    if (val === INHERIT_VALUE) {
      if (key in parentMap) {
        result[key] = parentMap[key];
      } else warnMissingInherit(key);
    } else if (val !== null) {
      result[key] = val;
    }
  }

  return result;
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
      merged[key] = resolveStateMap(parent ? parent[key] : undefined, val, key);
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

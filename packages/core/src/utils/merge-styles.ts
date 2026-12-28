import type { Styles } from '../styles/types';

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
 * Mode is determined by whether the child has the default state `_`:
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

/**
 * Chunk-specific cache key generation.
 *
 * Generates cache keys that only include styles relevant to a specific chunk,
 * enabling more granular caching and reuse.
 *
 * Enhanced to support predefined states:
 * - Global predefined states don't affect cache keys (constant across app)
 * - Local predefined states only affect cache keys if referenced in the chunk
 */

import { getFunctionsKey } from '../functions';
import {
  extractLocalPredefinedStates,
  extractPredefinedStateRefs,
} from '../states';
import type { Styles } from '../styles/types';

const _stringifyCache = new WeakMap<object, string>();

interface ChunkKeyEntry {
  /**
   * Flat `[key0, value0, key1, value1, …]` record of exactly what the key was
   * built from. Interleaving keeps an entry to one allocation.
   */
  snapshot: unknown[];
  key: string;
}

/**
 * Per-styles-object memo of generated keys, keyed by chunk name.
 *
 * Reading from this is free, so every call checks it. Writing to it is not:
 * the `WeakMap.set` plus the snapshot allocation measured ~35% of the cost of
 * generating a key from scratch, and it is pure waste for a styles object that
 * is never seen again. Callers therefore have to opt in via `reusable`, and
 * only for an object they know outlives the render that produced it.
 *
 * `Styles` is a plain mutable object, and nothing in the public
 * `computeStyles` / `useStyles` contract asks callers to freeze it, so a hit is
 * only returned after re-reading every value the key was built from and
 * confirming none of them changed. That check is deliberately shallow: it
 * compares the same references the serializers would have looked up in
 * their caches, so a memoized key is stale in exactly the cases the
 * un-memoized function was already stale in — an object-valued style mutated
 * in place — and in no others.
 */
const _chunkKeyCache = new WeakMap<object, Map<string, ChunkKeyEntry>>();

/**
 * Is `entry` still a valid key for this chunk of `styles`?
 *
 * True only when the chunk asks for the same style keys, in the same order,
 * and every one of them still reads back the value the key was built from.
 */
function isEntryFresh(
  styles: Styles,
  entry: ChunkKeyEntry,
  styleKeys: string[],
): boolean {
  const snapshot = entry.snapshot;
  const length = styleKeys.length;

  if (snapshot.length !== length * 2) return false;

  for (let i = 0, at = 0; i < length; i++, at += 2) {
    const key = styleKeys[i];
    if (snapshot[at] !== key || styles[key] !== snapshot[at + 1]) return false;
  }

  return true;
}

/**
 * Serialize a style value or the styles of a sub-element. Uses a WeakMap cache
 * for object values to avoid re-serializing the same references.
 *
 * The order of the keys is significant. A state map resolves by it (later keys
 * win), so `{ _: A, checked: B, disabled: C }` and
 * `{ _: A, disabled: C, checked: B }` style a checked, disabled element
 * differently and must not share a key. The rules of a sub-element follow it:
 * after `borderTopColor`, a `borderColor` sets the same thing again.
 *
 * A key that is `undefined` is left out, as if it was not written.
 */
function stringifyValue(value: unknown): string {
  if (value === null || value === undefined) return String(value);
  if (typeof value !== 'object') {
    return JSON.stringify(value);
  }

  const cached = _stringifyCache.get(value);
  if (cached !== undefined) return cached;

  let result: string;
  if (Array.isArray(value)) {
    result = '[' + value.map(stringifyValue).join(',') + ']';
  } else {
    const obj = value as Record<string, unknown>;
    result = '{';
    for (const key of Object.keys(obj)) {
      if (obj[key] === undefined) continue;
      if (result.length > 1) result += ',';
      result += `${JSON.stringify(key)}:${stringifyValue(obj[key])}`;
    }
    result += '}';
  }

  _stringifyCache.set(value, result);
  return result;
}

/**
 * Generate a cache key for a specific chunk.
 *
 * Only includes the styles that belong to this chunk, allowing
 * chunks to be cached independently.
 *
 * Also includes relevant local predefined states that are referenced
 * by this chunk's styles, and with the polyfill the local functions.
 *
 * @param styles - The full styles object
 * @param chunkName - Name of the chunk
 * @param styleKeys - Keys of styles belonging to this chunk
 * @param reusable - Pass `true` only when `styles` outlives this render and
 *   will be keyed again — a `tasty()` factory's own styles object, for
 *   instance. It stores the result so the next render can skip serializing
 *   every value again, which is worth doing only if there is a next render for
 *   this exact object. Freshly merged per-render objects must leave it `false`:
 *   storing them costs more than the key they would never reuse. Reading an
 *   existing entry does not require it.
 * @returns A stable cache key string
 */
export function generateChunkCacheKey(
  styles: Styles,
  chunkName: string,
  styleKeys: string[],
  reusable = false,
): string {
  let perStyles = _chunkKeyCache.get(styles as object);

  if (perStyles !== undefined) {
    const entry = perStyles.get(chunkName);
    if (entry !== undefined && isEntryFresh(styles, entry, styleKeys)) {
      return entry.key;
    }
  }

  const length = styleKeys.length;
  const snapshot: unknown[] = new Array(length * 2);

  for (let i = 0, at = 0; i < length; i++, at += 2) {
    const styleKey = styleKeys[i];
    snapshot[at] = styleKey;
    snapshot[at + 1] = styles[styleKey];
  }

  // Serialize only after every top-level value is captured, preserving the
  // observable read order for accessor-backed style objects.
  let key = chunkName;
  let chunkStylesStr = '';

  for (let at = 0; at < snapshot.length; at += 2) {
    const value = snapshot[at + 1];
    if (value !== undefined) {
      const serialized = stringifyValue(value);
      key += `\0${snapshot[at] as string}:${serialized}`;
      chunkStylesStr += serialized;
    }
  }

  const localStates = extractLocalPredefinedStates(styles);

  if (Object.keys(localStates).length > 0) {
    const relevantLocalStates: string[] = [];
    // Follow local aliases into the aliases they reference: `@a: '@b'` makes
    // `@b`'s definition part of what `@a` renders to. Global aliases resolve
    // against globals only and cannot change once styles exist, so the walk
    // stops at them.
    const refs = extractPredefinedStateRefs(chunkStylesStr);
    const seen = new Set(refs);

    // `for…of` re-reads the length, so names pushed below are visited too.
    for (const stateName of refs) {
      const definition = localStates[stateName];
      if (!definition) continue;

      relevantLocalStates.push(`${stateName}=${definition}`);

      for (const ref of extractPredefinedStateRefs(definition)) {
        if (!seen.has(ref)) {
          seen.add(ref);
          refs.push(ref);
        }
      }
    }

    if (relevantLocalStates.length > 0) {
      relevantLocalStates.sort();
      key = `[states:${relevantLocalStates.join('|')}]\0${key}`;
    }
  }

  key += getFunctionsKey(styles);

  if (reusable) {
    if (perStyles === undefined) {
      perStyles = new Map();
      _chunkKeyCache.set(styles as object, perStyles);
    }
    perStyles.set(chunkName, { snapshot, key });
  }

  return key;
}

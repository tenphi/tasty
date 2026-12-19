/**
 * Exclusive Condition Builder
 *
 * Transforms parsed style entries into exclusive conditions.
 * Each entry's condition is ANDed with the negation of all higher-priority conditions,
 * ensuring exactly one condition matches at any given time.
 */

import type { StyleValue } from '../utils/styles';

import type { ConditionNode } from './conditions';
import { and, isCompoundCondition, not, or, trueCondition } from './conditions';
import { branchesProduceDifferentContexts } from './materialize';
import { simplifyCondition } from './simplify';
import { emitWarning } from './warnings';

// ============================================================================
// Types
// ============================================================================

/**
 * Parsed style entry with condition
 */
interface ParsedStyleEntry {
  styleKey: string; // e.g., 'padding', 'fill'
  stateKey: string; // Original key: '', 'compact', '@media(w < 768px)'
  value: StyleValue; // The style value (before handler processing)
  condition: ConditionNode; // Parsed condition tree
  priority: number; // Order in original object (higher = higher priority)
  /**
   * When true (set by the standalone `_` key), this entry is a map-wide
   * fallback floor. It always applies (its condition is `TRUE`), opts out
   * of RECEIVING negation from higher-priority entries, and never negates
   * lower-priority entries. It is pulled out of the negation cascade and
   * handled separately. See `buildExclusiveConditions`.
   */
  floor?: boolean;
  /**
   * When true, the entry stands for the states a map without a `''` default
   * leaves unset (see `addUnsetRemainder`). It carries no value: the style is
   * absent from the snapshots it contributes to.
   */
  unset?: boolean;
}

/**
 * Style entry with exclusive condition
 */
export interface ExclusiveStyleEntry extends ParsedStyleEntry {
  exclusiveCondition: ConditionNode; // condition & !higherPriorityConditions
}

// ============================================================================
// Main Function
// ============================================================================

/**
 * Build exclusive conditions for a list of parsed style entries.
 *
 * The entries should be ordered by priority (highest priority first).
 *
 * For each entry, we compute:
 *   exclusiveCondition = condition & !prior[0] & !prior[1] & ...
 *
 * This ensures exactly one condition matches at any time.
 *
 * Example:
 *   Input (ordered highest to lowest priority):
 *     A: value1 (priority 2)
 *     B: value2 (priority 1)
 *     C: value3 (priority 0)
 *
 *   Output:
 *     A: A
 *     B: B & !A
 *     C: C & !A & !B
 *
 * @param entries Parsed style entries ordered by priority (highest first)
 * @returns Entries with exclusive conditions, filtered to remove impossible ones
 */
export function buildExclusiveConditions(
  entries: ParsedStyleEntry[],
): ExclusiveStyleEntry[] {
  const result: ExclusiveStyleEntry[] = [];
  const priorConditions: ConditionNode[] = [];

  // Pull the `_` fallback floor out of the negation cascade entirely. It
  // always applies (TRUE condition), never receives negation, and never
  // negates lower-priority entries — so the remaining entries can be built
  // with a plain, unconditional negation pass. The floor is re-appended
  // afterward with its TRUE exclusive condition.
  const floors: ParsedStyleEntry[] = [];

  for (const entry of entries) {
    if (entry.floor) {
      floors.push(entry);
      continue;
    }

    // Build: condition & !prior[0] & !prior[1] & ...
    let exclusive: ConditionNode = entry.condition;

    for (const prior of priorConditions) {
      // Cheap mutual-exclusivity pre-check: if this entry's own condition
      // already contradicts `prior` (e.g. `[theme=purple]` vs a prior
      // `[theme=green] & ...`), then `prior` can never match when this entry
      // does, so `!prior` is always true here and adds nothing. Skipping it
      // avoids De Morgan'ing `prior` into a wide OR of negations that would
      // otherwise feed an exponential Cartesian product at materialization.
      //
      // This only fires when the contradiction is structurally provable via
      // `simplifyCondition` (memoized, operates on the small pairwise AND).
      // The default entry (no positive terms) is unaffected and keeps its
      // full negation chain, which `orToCSS` recombines into compact :not().
      if (
        entry.condition.kind !== 'true' &&
        simplifyCondition(and(entry.condition, prior)).kind === 'false'
      ) {
        continue;
      }

      exclusive = and(exclusive, not(prior));
    }

    // Simplify the exclusive condition
    const simplified = simplifyCondition(exclusive);

    // Skip impossible conditions (simplified to FALSE)
    if (simplified.kind === 'false') {
      continue;
    }

    result.push({
      ...entry,
      exclusiveCondition: simplified,
    });

    // Every entry blocks the ones below it. That includes an entry whose
    // condition always holds — a tautological key, or same-value keys that
    // merged into one (`@media(w > 1px) | !@media(w > 1px)`): nothing below
    // it can apply, and negating it makes every lower entry FALSE. The bare
    // `''` default is TRUE too, but it is always the lowest priority, so
    // nothing comes after it.
    priorConditions.push(entry.condition);
  }

  // Re-append the fallback floor(s). Their exclusive condition is just their
  // own (TRUE) condition: always active, never negated.
  for (const floor of floors) {
    result.push({
      ...floor,
      exclusiveCondition: floor.condition,
    });
  }

  return result;
}

/**
 * Parse style entries from a value mapping object.
 *
 * @param styleKey The style key (e.g., 'padding')
 * @param valueMap The value mapping { '': '2x', 'compact': '1x', '@media(w < 768px)': '0.5x' }
 * @param parseCondition Function to parse state keys into conditions
 * @returns Parsed entries ordered by priority (highest first)
 */
export function parseStyleEntries(
  styleKey: string,
  valueMap: Record<string, StyleValue>,
  parseCondition: (stateKey: string) => ConditionNode,
): ParsedStyleEntry[] {
  const entries: ParsedStyleEntry[] = [];
  let floorEntry: ParsedStyleEntry | null = null;
  const keys = Object.keys(valueMap);

  keys.forEach((stateKey) => {
    const value = valueMap[stateKey];

    // The standalone `_` key is the map-wide fallback floor. It must be used
    // on its own — it cannot be combined with state logic (`_ & hovered`,
    // `_ | x`). A misused `_` is warned about and ignored.
    if (stateKey === '_') {
      floorEntry = {
        styleKey,
        stateKey,
        value,
        condition: trueCondition(),
        priority: 0,
        floor: true,
      };
      return;
    }

    if (isMisusedFallbackKey(stateKey)) {
      emitWarning(
        'INVALID_FALLBACK_KEY',
        `Style key "${stateKey}" (in "${styleKey}") combines the fallback "_" with ` +
          `other state logic. "_" can only be used on its own as a map-wide ` +
          `fallback floor. The key has been ignored.`,
      );
      return;
    }

    const condition =
      stateKey === '' ? trueCondition() : parseCondition(stateKey);

    entries.push({
      styleKey,
      stateKey,
      value,
      condition,
      priority: 0,
    });
  });

  // A floor combined only with a bare `""` default (and no other states) is
  // redundant: the `""` default would always be superseded by the floor, so
  // only the floor's value matters. Drop the `""` default and warn.
  if (floorEntry !== null) {
    const hasOtherStates = entries.some((e) => e.condition.kind !== 'true');
    const hasDefault = entries.some((e) => e.condition.kind === 'true');
    if (!hasOtherStates && hasDefault) {
      emitWarning(
        'REDUNDANT_DEFAULT_STATE',
        `Style "${styleKey}" defines both a "_" fallback and a "" default with no ` +
          `other states. The "" default is redundant (always superseded by "_"); ` +
          `the "_" value is used and the "" default is ignored.`,
      );
      // Only the floor remains; drop the redundant bare default.
      entries.length = 0;
    }
  }

  const normalized = normalizeDefaultStates(entries, styleKey);

  // Assign contiguous priorities: the fallback floor is always lowest
  // priority (0) so it sits first in the cascade (emitted before the states
  // that layer over it); the remaining entries follow in authored order.
  const ordered =
    floorEntry !== null ? [floorEntry, ...normalized] : normalized;
  ordered.forEach((entry, index) => {
    entry.priority = index;
  });

  // Reverse so highest priority (last in object) comes first for exclusive building
  // buildExclusiveConditions expects highest priority first
  ordered.reverse();

  return ordered;
}

/**
 * Give a map with no `''` default (and no `_` floor) an entry for the states
 * it leaves unset.
 *
 * A handler runs once per combination of its styles' entries. Without this
 * entry, a map such as `hide: { hovered: true }` has nothing to combine with
 * outside `hovered`, so the handler's other styles (`display: 'grid'`) would
 * render only inside the map's states.
 *
 * The entry is an implicit lowest-priority default, so the later stages give
 * it the negation of every state of the map, and drop it when those states
 * already cover everything. It is marked `unset`: the style stays absent
 * from the snapshot, as when the map is not set at all.
 *
 * It takes priority 0 and the map's keys move up by one, as beside an
 * explicit `''`, so both forms give the same cascade order.
 *
 * @param entries Parsed entries ordered by priority (highest first)
 */
export function addUnsetRemainder(
  entries: ParsedStyleEntry[],
  styleKey: string,
): ParsedStyleEntry[] {
  // A `''` default, a `_` floor or a key that always holds covers every state.
  for (const entry of entries) {
    if (entry.condition.kind === 'true') return entries;
  }

  const result: ParsedStyleEntry[] = entries.map((entry) => ({
    ...entry,
    priority: entry.priority + 1,
  }));
  result.push({
    styleKey,
    stateKey: '',
    value: undefined,
    condition: trueCondition(),
    priority: 0,
    unset: true,
  });

  return result;
}

/**
 * Detect a misused standalone `_` fallback key: a key that is not exactly
 * `_` but contains `_` as a standalone atom among state-logic operators
 * (`&`, `|`, `^`, `,`) or grouping parens. A `_` embedded in a longer token
 * (e.g. a modifier named `_private`) is not a misuse.
 */
export function isMisusedFallbackKey(stateKey: string): boolean {
  if (stateKey === '_' || !stateKey.includes('_')) return false;
  return /(?:^|[\s&|^,(])_(?:[\s&|^,)]|$)/.test(stateKey);
}

/**
 * Resolve the bare `''` default state (`condition.kind === 'true'`) in a
 * style value map.
 *
 * The bare default only behaves correctly as the **first** (lowest-priority)
 * key. When it appears later, `buildExclusiveConditions` processes it first
 * (after the reverse), never adds it to the prior list, and never negates it
 * — so it silently overrides every state authored before it.
 *
 * This function, given entries in authored order, moves a misplaced bare
 * default to the front (lowest priority), preserving the relative order of
 * all other entries, and emits a `MISPLACED_DEFAULT_STATE` warning.
 *
 * The `_` fallback floor is pulled out before this runs (see
 * `parseStyleEntries`), so only the bare `''` default is considered here.
 */
function normalizeDefaultStates(
  entries: ParsedStyleEntry[],
  styleKey: string,
): ParsedStyleEntry[] {
  const defaultPos = entries.findIndex((e) => e.condition.kind === 'true');

  // No bare default, or already first: nothing to do (the common case).
  if (defaultPos <= 0) {
    return entries;
  }

  const defaultEntry = entries[defaultPos];
  emitWarning(
    'MISPLACED_DEFAULT_STATE',
    `Style "${styleKey}" defines the default state "${defaultEntry.stateKey}" ` +
      `after other states. A bare default ("") must be the first key, ` +
      `otherwise it overrides the states above it. It has been moved to the ` +
      `first position. Define default states first.`,
  );

  return [
    defaultEntry,
    ...entries.slice(0, defaultPos),
    ...entries.slice(defaultPos + 1),
  ];
}

/**
 * Merge parsed entries that share the same value.
 *
 * When multiple **non-default** state keys map to the same value, their
 * conditions can be combined with OR and treated as a single entry.
 * This must happen **before** exclusive expansion and OR branch splitting
 * to avoid combinatorial explosion and duplicate CSS output.
 *
 * **Merging must preserve the authored cascade.** Merging two same-value
 * entries with priorities `p_h > p_l` lifts the lower-priority entry up
 * to `p_h` and changes the "blocker" for intermediate-priority entries
 * from `!C_h` to `!(C_h | C_l) = !C_h & !C_l`. The added `!C_l`
 * constraint can incorrectly block an intermediate entry that should
 * have won.
 *
 * Two same-value entries with conditions `C_h` (higher priority) and
 * `C_l` (lower priority) are safe to merge iff for every entry
 * `e_m` strictly between them in priority with a different value,
 *
 *     simplify(C_m & C_l & !C_h) = FALSE
 *
 * i.e. there is no scenario where the intermediate state could have
 * matched (`C_m`), the lower-priority same-value entry would also have
 * matched (`C_l`), and the higher-priority entry would not (`!C_h`).
 * In such scenarios the intermediate is supposed to win; the merge
 * would block it by introducing `!C_l`.
 *
 * Example (UNSAFE — must not merge):
 * `{ hovered: 'red', pressed: 'blue', disabled: 'red' }`.
 * C_h = disabled, C_l = hovered, C_m = pressed. `pressed & hovered &
 * !disabled` is satisfiable (three independent modifiers), so the
 * intermediate `pressed` would lose to a merged red rule when both
 * `pressed` and `hovered` are active — breaking the cascade
 * `disabled > pressed > hovered`.
 *
 * Example (SAFE — still merges):
 * `{ '': light, '@dark': dark, '@hc': hc, '@dark & @hc': dark }`.
 * C_h = `@dark & @hc`, C_l = `@dark`, C_m = `@hc`.
 * `@hc & @dark & !(@dark & @hc) = @hc & @dark & (!@dark | !@hc)`
 * simplifies to FALSE, so merging the two darks into one `@dark` rule
 * at the higher priority does not affect the `@hc` rule.
 *
 * Default (TRUE) entries are never merged with non-default entries.
 * Merging `TRUE | X` collapses to `TRUE`, destroying the non-default
 * condition's participation in exclusive building. Stage 6
 * `mergeByValue` handles combining rules with identical CSS output
 * after exclusive conditions are correctly built.
 *
 * The merged entry keeps the highest priority of the merged entries.
 */
export function mergeEntriesByValue(
  entries: ParsedStyleEntry[],
): ParsedStyleEntry[] {
  if (entries.length <= 1) return entries;

  const merged: ParsedStyleEntry[] = [];

  for (const entry of entries) {
    // Defaults are never merged with non-defaults. The `_` fallback floor
    // has a `TRUE` condition, so this same guard excludes it from merging;
    // it participates in Stage 6 `mergeByValue` later instead.
    if (entry.condition.kind === 'true') {
      merged.push(entry);
      continue;
    }

    const valueKey = serializeValue(entry.value);
    let mergeIdx = -1;

    // Find the most recent merged entry with the same value such that
    // merging is provably safe with respect to every different-value
    // entry strictly between them in priority order.
    for (let j = merged.length - 1; j >= 0; j--) {
      const prev = merged[j];
      if (prev.condition.kind === 'true') continue;
      if (serializeValue(prev.value) !== valueKey) continue;

      // An intermediate that always holds (a tautological key, or keys that
      // already merged into one) is checked like any other: it blocks every
      // entry below it. The `''` default and the `_` floor are always the
      // lowest priorities, so they are never intermediates.
      let safe = true;
      for (let k = j + 1; k < merged.length; k++) {
        const inter = merged[k];
        if (serializeValue(inter.value) === valueKey) continue;

        // Safety: simplify(C_m & C_l & !C_h) must be FALSE.
        // C_h = prev.condition, C_l = entry.condition, C_m = inter.condition.
        const conflict = simplifyCondition(
          and(inter.condition, entry.condition, not(prev.condition)),
        );
        if (conflict.kind !== 'false') {
          safe = false;
          break;
        }
      }

      if (safe) {
        mergeIdx = j;
        break;
      }
    }

    if (mergeIdx >= 0) {
      const prev = merged[mergeIdx];
      const newCondition = simplifyCondition(
        or(prev.condition, entry.condition),
      );
      // `prev` was processed before `entry`, so its priority is always
      // greater or equal. Keep `Math.max` for clarity of intent.
      merged[mergeIdx] = {
        styleKey: prev.styleKey,
        stateKey: `${prev.stateKey} | ${entry.stateKey}`,
        value: prev.value,
        condition: newCondition,
        priority: Math.max(prev.priority, entry.priority),
      };
    } else {
      merged.push(entry);
    }
  }

  // `merged` is already highest-priority-first by construction: input
  // entries arrive in that order, merges update an entry in place
  // without changing its priority, and no insert/delete reorders the
  // array.
  return merged;
}

function serializeValue(value: StyleValue): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value);
  }
  return JSON.stringify(value);
}

// ============================================================================
// Compound State Extraction
// ============================================================================

/**
 * Atoms are tracked as bits of a 32-bit mask. A map with more distinct
 * atoms than that is left for the later stages to handle unreduced.
 */
const MAX_EXTRACTION_ATOMS = 32;

/**
 * A key of the value map as the don't-care analysis sees it: the set of
 * top-level AND atoms it requires (as a bitmask) and the value it selects.
 */
interface CascadeKey {
  mask: number;
  value: string;
}

/**
 * Eliminate don't-care state atoms from a value map.
 *
 * A value map is a priority cascade: the last authored key whose
 * condition holds wins, and the bare `''` default is always the lowest
 * priority. An atom is a **don't-care** when flipping it never changes
 * which value wins, for any combination of the other atoms. Every key
 * that mentions a don't-care atom is dropped: with the atom forced absent
 * those keys never match, and by definition the winning value is the
 * same with the atom absent as with it present.
 *
 * The analysis is over the cascade, not over individual keys. A key is
 * *not* made redundant by a same-value key with the atom removed — in
 * `{ '': A, checked: B, 'invalid & checked': C, disabled: A }` the
 * `disabled` key matches `''` but still outranks `checked`, so an element
 * that is both disabled and checked gets `A`, and `disabled` must stay.
 *
 * This runs **before** condition parsing so that downstream stages
 * (`mergeEntriesByValue`, `buildExclusiveConditions`, materialization)
 * never see the irrelevant dimension, producing simpler, smaller CSS.
 *
 * Atoms are the top-level `&` operands of a key, compared as strings and
 * treated as independent booleans. A key with `|`, `^`, or `,` at the top
 * level is a single opaque atom. Real atoms can be related (`theme=dark`
 * vs `theme=light`, nested media ranges); that only rules combinations
 * out, so an atom that is a don't-care over independent booleans is also
 * one for every state that can really occur.
 *
 * @example
 *   { '': A, '@dark': B, '@hc': A, '@dark & @hc': B }
 *   // @hc is a don't-care → { '': A, '@dark': B }
 */
export function extractCompoundStates(
  valueMap: Record<string, StyleValue>,
): Record<string, StyleValue> {
  const keys = Object.keys(valueMap);

  if (keys.length < 3 || !keys.some((k) => k.includes('&'))) {
    return valueMap;
  }

  const atomBits = new Map<string, number>();
  const masks = new Map<string, number>();
  // Lowest priority first.
  const cascade: CascadeKey[] = [];
  let hasFloor = false;

  for (const key of keys) {
    // The `_` fallback floor is not part of the cascade (it always applies
    // underneath it), and a misused `_` key is ignored by parseStyleEntries.
    // Both are kept verbatim and never looked into.
    if (key === '_' || isMisusedFallbackKey(key)) {
      hasFloor ||= key === '_';
      continue;
    }

    let mask = 0;
    for (const atom of splitTopLevelAnd(key) ?? [key]) {
      let bit = atomBits.get(atom);
      if (bit === undefined) {
        if (atomBits.size === MAX_EXTRACTION_ATOMS) return valueMap;
        bit = 1 << atomBits.size;
        atomBits.set(atom, bit);
      }
      mask |= bit;
    }

    masks.set(key, mask);
    const entry = { mask, value: serializeValue(valueMap[key]) };
    // A misplaced `''` is moved to the lowest priority by
    // normalizeDefaultStates, so that is where it resolves.
    if (key === '') cascade.unshift(entry);
    else cascade.push(entry);
  }

  let dropMask = 0;
  for (const bit of atomBits.values()) {
    if (isDontCare(cascade, bit)) dropMask |= bit;
  }

  if (dropMask === 0) return valueMap;

  const newMap: Record<string, StyleValue> = {};
  let keptStates = false;
  for (const key of keys) {
    const mask = masks.get(key);
    if (mask !== undefined && mask & dropMask) continue;
    newMap[key] = valueMap[key];
    keptStates ||= mask !== undefined && key !== '';
  }

  // `{ _: F, '': A }` means "use the floor" (see parseStyleEntries), so a
  // reduction must not leave a floor alone with the default: that would
  // replace `A` with `F`. Keep the original states instead.
  if (hasFloor && !keptStates && '' in newMap) return valueMap;

  return newMap;
}

/**
 * The value the cascade resolves to when exactly the atoms in `state` hold:
 * that of the highest-priority key whose atoms are all in `state`, or
 * `undefined` when no key matches.
 */
function resolveCascade(
  cascade: CascadeKey[],
  state: number,
): string | undefined {
  for (let i = cascade.length - 1; i >= 0; i--) {
    if ((cascade[i].mask & ~state) === 0) return cascade[i].value;
  }
  return undefined;
}

/**
 * Is the atom at `bit` a don't-care — does flipping it leave the resolved
 * value unchanged in every state?
 *
 * Checking every state would be exponential, but only a few can tell the
 * two cases apart. If flipping the atom changes the result in some state,
 * the winner with the atom set is some key `K1` that contains it, and the
 * winner without it is some key `K0` that does not (or nothing). Every key
 * that matches the smaller state `(K1 minus the atom) ∪ K0` also matches the
 * original one, so the same two keys still win there. Trying that state for
 * every such pair of keys is enough.
 */
function isDontCare(cascade: CascadeKey[], bit: number): boolean {
  for (const withAtom of cascade) {
    if ((withAtom.mask & bit) === 0) continue;

    const base = withAtom.mask & ~bit;

    // No key without the atom matches: `K0` is "nothing".
    if (resolveCascade(cascade, base) !== resolveCascade(cascade, base | bit)) {
      return false;
    }

    for (const withoutAtom of cascade) {
      if (withoutAtom.mask & bit) continue;

      const state = base | withoutAtom.mask;
      if (
        resolveCascade(cascade, state) !== resolveCascade(cascade, state | bit)
      ) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Split a state key by top-level `&` operators.
 *
 * Returns `null` if the key contains `|`, `^`, or `,` at the top level
 * (making it ineligible for atom-level extraction).
 * Returns `[]` for the empty string (default key).
 */
function splitTopLevelAnd(key: string): string[] | null {
  if (key === '') return [];

  const parts: string[] = [];
  let depth = 0;
  let current = '';

  for (const ch of key) {
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;

    if (depth === 0) {
      if (ch === '&') {
        const trimmed = current.trim();
        if (trimmed) parts.push(trimmed);
        current = '';
        continue;
      }
      if (ch === '|' || ch === '^' || ch === ',') {
        return null;
      }
    }

    current += ch;
  }

  const trimmed = current.trim();
  if (trimmed) parts.push(trimmed);

  return parts;
}

/**
 * Check if a value is a style value mapping (object with state keys)
 */
export function isValueMapping(
  value: StyleValue | Record<string, StyleValue>,
): value is Record<string, StyleValue> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    !(value instanceof Date)
  );
}

// ============================================================================
// OR Expansion
// ============================================================================

/**
 * Expand OR conditions in parsed entries into multiple exclusive entries.
 *
 * For an entry with condition `A | B | C`, this creates 3 entries:
 *   - condition: A
 *   - condition: B & !A
 *   - condition: C & !A & !B
 *
 * This ensures OR branches are mutually exclusive BEFORE the main
 * exclusive condition building pass.
 *
 * @param entries Parsed entries (may contain OR conditions)
 * @returns Expanded entries with OR branches made exclusive
 */
export function expandOrConditions(
  entries: ParsedStyleEntry[],
): ParsedStyleEntry[] {
  const result: ParsedStyleEntry[] = [];

  for (const entry of entries) {
    const expanded = expandSingleEntry(entry);
    result.push(...expanded);
  }

  return result;
}

/**
 * Expand a single entry's OR condition into multiple exclusive entries.
 *
 * Note: branches are NOT sorted by at-rule context here (unlike the
 * `expandExclusiveOrs` pass below). User-authored ORs in state keys aren't
 * the product of De Morgan negation, so each branch is expected to render
 * independently in its own scope and at-rule sort isn't load-bearing.
 * The post-build pass needs the sort because it has to preserve at-rule
 * wrapping across branches that came from negating a compound at-rule.
 *
 * Skip optimisation: when every branch renders into the same at-rule /
 * root / parent / own context (see "Key Design Decision #2" in
 * `docs/pipeline.md`), forcing mutual exclusivity here produces dead
 * `B & !A`-style branches that materialization later folds back into
 * `:is(A, B)`. Bail out and let `materialize.ts` collapse the OR via
 * `mergeVariantsIntoSelectorGroups`. Cross-entry exclusivity is still
 * enforced by `buildExclusiveConditions`; the post-build `expandExclusiveOrs`
 * pass still handles De Morgan ORs whose branches actually differ in
 * context.
 */
function expandSingleEntry(entry: ParsedStyleEntry): ParsedStyleEntry[] {
  const orBranches = collectOrBranches(entry.condition);

  // If no OR (single branch), return as-is
  if (orBranches.length <= 1) {
    return [entry];
  }

  // Skip OR expansion when all branches share the same at-rule context.
  // Pure-selector ORs (e.g. `:hover | :focus`,
  // `:-webkit-autofill | :autofill`) are better merged into `:is(...)` at
  // materialization than expanded into mutually-exclusive cascades.
  if (!branchesProduceDifferentContexts(orBranches)) {
    return [entry];
  }

  // Make each OR branch exclusive from prior branches
  const result: ParsedStyleEntry[] = [];
  const priorBranches: ConditionNode[] = [];

  for (let i = 0; i < orBranches.length; i++) {
    const branch = orBranches[i];

    // Build: branch & !prior[0] & !prior[1] & ...
    let exclusiveBranch: ConditionNode = branch;
    for (const prior of priorBranches) {
      exclusiveBranch = and(exclusiveBranch, not(prior));
    }

    // Simplify to detect impossible combinations
    const simplified = simplifyCondition(exclusiveBranch);

    // Skip impossible branches
    if (simplified.kind === 'false') {
      priorBranches.push(branch);
      continue;
    }

    result.push({
      ...entry,
      stateKey: `${entry.stateKey}[${i}]`, // Mark as expanded branch
      condition: simplified,
      // Keep same priority - all branches from same entry have same priority
    });

    priorBranches.push(branch);
  }

  return result;
}

/**
 * Collect top-level OR branches from a condition.
 *
 * For `A | B | C`, returns [A, B, C]
 * For `A & B`, returns [A & B] (single branch)
 * For `A | (B & C)`, returns [A, B & C]
 */
function collectOrBranches(condition: ConditionNode): ConditionNode[] {
  if (condition.kind === 'true' || condition.kind === 'false') {
    return [condition];
  }

  if (isCompoundCondition(condition) && condition.operator === 'OR') {
    // Flatten nested ORs
    const branches: ConditionNode[] = [];
    for (const child of condition.children) {
      branches.push(...collectOrBranches(child));
    }
    return branches;
  }

  // Not an OR - return as single branch
  return [condition];
}

// ============================================================================
// Post-Build OR Expansion (for De Morgan ORs)
// ============================================================================

/**
 * Expand OR conditions in exclusive entries AFTER buildExclusiveConditions.
 *
 * This handles ORs that arise from De Morgan expansion during negation:
 *   !(A & B) = !A | !B
 *
 * These ORs need to be made exclusive to avoid overlapping CSS rules:
 *   !A | !B  →  !A | (A & !B)
 *
 * This is logically equivalent but ensures each branch has proper context.
 *
 * Example:
 *   Input: { "": V1, "@supports(...) & :has()": V2 }
 *   V2's exclusive = @supports & :has
 *   V1's exclusive = !(@supports & :has) = !@supports | !:has
 *
 *   Without this fix: V1 gets two rules:
 *     - @supports (not ...) → V1  ✓
 *     - :not(:has()) → V1  ✗ (missing @supports context!)
 *
 *   With this fix: V1 gets two exclusive rules:
 *     - @supports (not ...) → V1  ✓
 *     - @supports (...) { :not(:has()) } → V1  ✓ (proper context!)
 */
export function expandExclusiveOrs(
  entries: ExclusiveStyleEntry[],
): ExclusiveStyleEntry[] {
  const result: ExclusiveStyleEntry[] = [];

  for (const entry of entries) {
    const expanded = expandExclusiveConditionOrs(entry);
    result.push(...expanded);
  }

  return result;
}

/**
 * Rank an OR branch for exclusive expansion ordering. Lower rank is
 * processed first (becomes the more "outer" / less-constrained branch):
 *   0 — branch involves `@supports` (feature-detection guard)
 *   1 — branch involves another at-rule (media / container / starting)
 *   2 — branch is pure selector context (modifiers / pseudos)
 */
function orBranchRank(node: ConditionNode): 0 | 1 | 2 {
  if (node.kind === 'state') {
    if (node.type === 'supports') return 0;
    if (
      node.type === 'media' ||
      node.type === 'container' ||
      node.type === 'starting'
    ) {
      return 1;
    }
  } else if (node.kind === 'compound') {
    let rank: 0 | 1 | 2 = 2;
    for (const child of node.children) {
      const childRank = orBranchRank(child);
      if (childRank === 0) return 0;
      if (childRank === 1) rank = 1;
    }
    return rank;
  }

  return 2;
}

/**
 * Sort OR branches to prioritize at-rule conditions first, with
 * `@supports` branches ahead of all other at-rules.
 *
 * This is critical for correct CSS generation. For `!A | !B` where A is at-rule
 * and B is modifier, we want:
 *   - Branch 0: !A (at-rule negation - covers "no @supports/media" case)
 *   - Branch 1: A & !B (modifier negation with at-rule context)
 *
 * If we process in wrong order (!B first), we'd get:
 *   - Branch 0: !B (modifier negation WITHOUT at-rule context - WRONG!)
 *   - Branch 1: B & !A (at-rule negation with modifier - incomplete coverage)
 *
 * The extra `@supports`-first tier matters when a feature query guards a
 * dependent query. For `!(S & C) = !S | !C` (S = `@supports(...)`, C =
 * `@container scroll-state(...)`), `simplify` sorts the branches
 * alphabetically into `[!C, !S]`. Expanding in that order would emit `!C`
 * as a bare `@container (not scroll-state(...))` — meaningless where the
 * feature is unsupported, so the default would never apply there. Putting
 * `!S` first yields `!S | (S & !C)`: a bare supports fallback plus the
 * dependent negation nested in the supported scope.
 */
function sortOrBranchesForExpansion(
  branches: ConditionNode[],
): ConditionNode[] {
  return branches.sort((a, b) => orBranchRank(a) - orBranchRank(b));
}

/**
 * Expand ORs in a single entry's exclusive condition
 */
function expandExclusiveConditionOrs(
  entry: ExclusiveStyleEntry,
): ExclusiveStyleEntry[] {
  let orBranches = collectOrBranches(entry.exclusiveCondition);

  // If no OR (single branch), return as-is
  if (orBranches.length <= 1) {
    return [entry];
  }

  // Skip OR expansion when all branches share the same at-rule context.
  // De Morgan ORs across different at-rule scopes (e.g.
  // `!@supports | !:has`) still need exclusive splitting so each branch
  // ends up in the correct at-rule wrapper, but pure-selector ORs
  // (`:hover | :focus`, `:-webkit-autofill | :autofill`) collapse
  // cleanly via `:is(...)` at materialization. Matches the same
  // heuristic used by `makeOrBranchesExclusive` in `materialize.ts` and
  // by Stage 2a above.
  if (!branchesProduceDifferentContexts(orBranches)) {
    return [entry];
  }

  // Sort branches so at-rule conditions come first
  // This ensures proper context inheritance during expansion
  orBranches = sortOrBranchesForExpansion(orBranches);

  // Make each OR branch exclusive from prior branches
  const result: ExclusiveStyleEntry[] = [];
  const priorBranches: ConditionNode[] = [];

  for (let i = 0; i < orBranches.length; i++) {
    const branch = orBranches[i];

    // Build: branch & !prior[0] & !prior[1] & ...
    // This transforms: !A | !B  →  !A, !B & !!A  =  !A, (A & !B)
    let exclusiveBranch: ConditionNode = branch;
    for (const prior of priorBranches) {
      exclusiveBranch = and(exclusiveBranch, not(prior));
    }

    // Simplify to detect impossible combinations and clean up double negations
    const simplified = simplifyCondition(exclusiveBranch);

    // Skip impossible branches
    if (simplified.kind === 'false') {
      priorBranches.push(branch);
      continue;
    }

    result.push({
      ...entry,
      stateKey: `${entry.stateKey}[or:${i}]`, // Mark as expanded OR branch
      exclusiveCondition: simplified,
    });

    priorBranches.push(branch);
  }

  return result;
}

/**
 * Contradiction Detection for Parsed CSS Conditions
 *
 * After conditions are converted into their parsed CSS shapes
 * (`ParsedMediaCondition`, `ParsedContainerCondition`,
 * `ParsedSupportsCondition`), variant merging in `materialize.ts` needs to
 * detect impossible combinations a second time at this lower level — the
 * tree-level simplifier in `simplify.ts` operates on `ConditionNode`s,
 * which can't see post-parse details like dimension bounds collapsing or
 * style-query property conflicts.
 *
 * Functions in this module are pure and self-contained; they take parsed
 * conditions and return booleans. They share no state with each other or
 * with the rest of the materialization pipeline.
 */

import { getRangeUnit } from './conditions';
import type {
  ParsedContainerCondition,
  ParsedMediaCondition,
  ParsedSupportsCondition,
} from './materialize-types';

/**
 * Generic deduplication by a key extraction function.
 * Preserves insertion order, keeping the first occurrence of each key.
 */
function dedupeByKey<T>(items: T[], getKey: (item: T) => string): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const key = getKey(item);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  }
  return result;
}

export function dedupeMediaConditions(
  conditions: ParsedMediaCondition[],
): ParsedMediaCondition[] {
  return dedupeByKey(
    conditions,
    (c) => `${c.subtype}|${c.condition}|${c.negated}`,
  );
}

export function dedupeContainerConditions(
  conditions: ParsedContainerCondition[],
): ParsedContainerCondition[] {
  return dedupeByKey(
    conditions,
    (c) => `${c.name ?? ''}|${c.condition}|${c.negated}`,
  );
}

export function dedupeSupportsConditions(
  conditions: ParsedSupportsCondition[],
): ParsedSupportsCondition[] {
  return dedupeByKey(
    conditions,
    (c) => `${c.subtype}|${c.condition}|${c.negated}`,
  );
}

/**
 * Check if supports conditions contain contradictions
 * e.g., @supports(display: grid) AND NOT @supports(display: grid)
 */
export function hasSupportsContradiction(
  conditions: ParsedSupportsCondition[],
): boolean {
  const conditionMap = new Map<string, boolean>(); // key -> isPositive

  for (const cond of conditions) {
    const key = `${cond.subtype}|${cond.condition}`;
    const existing = conditionMap.get(key);
    if (existing !== undefined && existing !== !cond.negated) {
      return true; // Contradiction: positive AND negated
    }
    conditionMap.set(key, !cond.negated);
  }

  return false;
}

/**
 * Check if a set of media conditions contains contradictions
 * e.g., (prefers-color-scheme: light) AND NOT (prefers-color-scheme: light)
 * or (width >= 900px) AND (width < 600px)
 *
 * Uses parsed media conditions for efficient analysis without regex parsing.
 */
export function hasMediaContradiction(
  conditions: ParsedMediaCondition[],
): boolean {
  // Track conditions by subtype and value to detect A and NOT A.
  const polarities = new Map<string, boolean>(); // key -> isPositive

  // Track dimension conditions for range contradiction detection (non-negated only)
  const dimensionsByDim = new Map<
    string,
    {
      lowerBound: number | null;
      lowerInclusive: boolean;
      upperBound: number | null;
      upperInclusive: boolean;
    }
  >();

  for (const cond of conditions) {
    const key = `${cond.subtype}|${
      cond.subtype === 'type' ? cond.mediaType || 'all' : cond.condition
    }`;
    const existing = polarities.get(key);
    if (existing !== undefined && existing !== !cond.negated) {
      return true;
    }
    polarities.set(key, !cond.negated);

    // Negated dimensions are handled by the direct contradiction check.
    if (cond.subtype !== 'dimension' || cond.negated) continue;

    // Only bounds in the same unit can contradict each other.
    const unit = getRangeUnit(cond);
    if (unit === null) continue;

    const rangeKey = `${cond.dimension || 'width'}|${unit}`;
    let bounds = dimensionsByDim.get(rangeKey);
    if (!bounds) {
      bounds = {
        lowerBound: null,
        lowerInclusive: true,
        upperBound: null,
        upperInclusive: true,
      };
      dimensionsByDim.set(rangeKey, bounds);
    }

    if (cond.lowerBound?.valueNumeric != null) {
      const { valueNumeric: value, inclusive } = cond.lowerBound;
      if (bounds.lowerBound === null || value > bounds.lowerBound) {
        bounds.lowerBound = value;
        bounds.lowerInclusive = inclusive;
      } else if (value === bounds.lowerBound && !inclusive) {
        bounds.lowerInclusive = false;
      }
    }
    if (cond.upperBound?.valueNumeric != null) {
      const { valueNumeric: value, inclusive } = cond.upperBound;
      if (bounds.upperBound === null || value < bounds.upperBound) {
        bounds.upperBound = value;
        bounds.upperInclusive = inclusive;
      } else if (value === bounds.upperBound && !inclusive) {
        bounds.upperInclusive = false;
      }
    }

    // A range is empty when its bounds cross, or meet with either one
    // exclusive: `600px <= w <= 600px` still matches 600px.
    if (
      bounds.lowerBound !== null &&
      bounds.upperBound !== null &&
      (bounds.lowerBound > bounds.upperBound ||
        (bounds.lowerBound === bounds.upperBound &&
          !(bounds.lowerInclusive && bounds.upperInclusive)))
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Whether style queries of one container ask for a value that can't exist:
 * `style(--size: a)` and `style(--size: b)`, or a query and its negation.
 *
 * `not style(--size)` and `style(--size: 0px)` can hold together: the first
 * one also holds for a property that has its initial value.
 */
export function hasContainerStyleContradiction(
  conditions: ParsedContainerCondition[],
): boolean {
  const polarities = new Map<string, boolean>();
  const values = new Map<string, string>();

  for (const { subtype, name, condition, ...query } of conditions) {
    if (subtype !== 'style') continue;

    const key = `${name ?? ''} ${condition}`;
    if ((polarities.get(key) ?? query.negated) !== query.negated) return true;
    polarities.set(key, query.negated);

    if (query.negated || query.propertyValue === undefined) continue;

    const subject = `${name ?? ''} ${query.property}`;
    const { propertyValue } = query;
    if ((values.get(subject) ?? propertyValue) !== propertyValue) return true;
    values.set(subject, propertyValue);
  }

  return false;
}

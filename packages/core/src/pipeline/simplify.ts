/**
 * Condition Simplification Engine
 *
 * Simplifies condition trees by applying boolean algebra rules,
 * detecting contradictions, merging ranges, and deduplicating terms.
 *
 * This is critical for:
 * 1. Detecting invalid combinations (A & !A → FALSE)
 * 2. Reducing CSS output size
 * 3. Producing cleaner selectors
 */

import { Lru } from '../parser/lru';

import type {
  ConditionNode,
  ContainerCondition,
  MediaCondition,
  ModifierCondition,
  NumericBound,
  OwnCondition,
  RootCondition,
} from './conditions';
import {
  and,
  buildDimensionCondition,
  createOwnCondition,
  createParentCondition,
  createRootCondition,
  falseCondition,
  getConditionUniqueId,
  getRangeUnit,
  not,
  or,
  trueCondition,
} from './conditions';

// ============================================================================
// Caching
// ============================================================================

const simplifyCache = new Lru<string, ConditionNode>(5000);

// ============================================================================
// Main Simplify Function
// ============================================================================

/**
 * Simplify a condition tree aggressively.
 *
 * This applies all possible simplification rules:
 * - Boolean algebra (identity, annihilator, idempotent, absorption)
 * - Contradiction detection (A & !A → FALSE)
 * - Tautology detection (A | !A → TRUE)
 * - Range intersection for numeric queries
 * - Attribute value conflict detection
 * - Deduplication and sorting
 */
export function simplifyCondition(node: ConditionNode): ConditionNode {
  // Check cache
  const key = getConditionUniqueId(node);
  const cached = simplifyCache.get(key);
  if (cached) {
    return cached;
  }

  const result = simplifyInner(node);

  // Cache result
  simplifyCache.set(key, result);

  return result;
}

/**
 * Clear the simplify cache (for testing)
 */
export function clearSimplifyCache(): void {
  simplifyCache.clear();
}

// ============================================================================
// Inner Simplification
// ============================================================================

function simplifyInner(node: ConditionNode): ConditionNode {
  // Base cases
  if (node.kind === 'true' || node.kind === 'false') {
    return node;
  }

  // State conditions: most are leaves, but @root / @own / @parent wrap a
  // nested condition that benefits from the same simplification (e.g.
  // `@root(schema=dark & schema=light)` → inner is FALSE → wrapper is FALSE).
  // Only descend on non-negated wrappers; negated wrappers would need
  // additional reasoning (`!@root(FALSE)` = TRUE) that isn't worth the
  // surface area for the current bug.
  if (node.kind === 'state') {
    if (
      (node.type === 'root' || node.type === 'own' || node.type === 'parent') &&
      !node.negated
    ) {
      const simplifiedInner = simplifyInner(node.innerCondition);
      if (simplifiedInner.kind === 'false') return falseCondition();
      if (simplifiedInner === node.innerCondition) return node;
      if (node.type === 'root') {
        return createRootCondition(simplifiedInner, false, node.raw);
      }
      if (node.type === 'own') {
        return createOwnCondition(simplifiedInner, false, node.raw);
      }
      return createParentCondition(
        simplifiedInner,
        node.direct,
        false,
        node.raw,
      );
    }
    return node;
  }

  // Compound conditions - recursively simplify.
  // Memoize compound results: the cross-level pruning pass
  // (`pruneContradictedOrBranches`) re-simplifies many overlapping
  // `AND(branch, ...siblings)` combinations, so caching by structural id
  // turns repeated work into O(1) lookups and tames otherwise exponential
  // blowup on wide exclusive conditions (large state maps).
  if (node.kind === 'compound') {
    // A result inside a pruning test can be less simplified, so it has a key
    // of its own.
    const id = getConditionUniqueId(node);
    const key = pruneDepth === 0 ? id : `${pruneDepth}|${id}`;
    const cached = simplifyCache.get(key);
    if (cached) {
      return cached;
    }

    // First, recursively simplify all children
    const simplifiedChildren = node.children.map((c) => simplifyInner(c));

    // Then apply compound-specific simplifications
    const result =
      node.operator === 'AND'
        ? simplifyAnd(simplifiedChildren)
        : simplifyOr(simplifiedChildren);

    simplifyCache.set(key, result);
    return result;
  }

  return node;
}

// ============================================================================
// AND Simplification
// ============================================================================

function simplifyAnd(children: ConditionNode[]): ConditionNode {
  let terms: ConditionNode[] = [];

  // ─── Pass 1: flatten + identity/annihilator ────────────────────────────
  // Flatten nested ANDs, drop TRUE children, short-circuit on any FALSE.
  for (const child of children) {
    if (child.kind === 'false') {
      // AND with FALSE → FALSE
      return falseCondition();
    }
    if (child.kind === 'true') {
      // AND with TRUE → skip (identity)
      continue;
    }
    if (child.kind === 'compound' && child.operator === 'AND') {
      // Flatten nested AND
      terms.push(...child.children);
    } else {
      terms.push(child);
    }
  }

  // Empty → TRUE
  if (terms.length === 0) {
    return trueCondition();
  }

  // Single term → return it
  if (terms.length === 1) {
    return terms[0];
  }

  // ─── Pass 2: filter contradictions ─────────────────────────────────────
  // Any of these indicates the conjunction can never be satisfied.

  // Check for contradictions
  if (hasContradiction(terms)) {
    return falseCondition();
  }

  // Check for range contradictions in media/container queries
  if (hasRangeContradiction(terms)) {
    return falseCondition();
  }

  // Check for attribute value conflicts
  if (hasAttributeConflict(terms)) {
    return falseCondition();
  }

  // Check for container style query conflicts
  if (hasContainerStyleConflict(terms)) {
    return falseCondition();
  }

  // ─── Passes 3-5: redundancy elimination + boolean reductions ───────────
  // Run to a fixpoint: Pass 5 (`pruneContradictedOrBranches`) can collapse
  // single-branch ORs into flat AND siblings, which then expose fresh
  // implied negations for Pass 3 (`removeImpliedNegations`) and absorption
  // targets for Pass 4. Without re-running, an exclusive condition like
  // `[theme=gray] & OR(!proc, !theme=rose)` keeps a redundant
  // `:not([theme=rose])` term even though `[theme=gray]` already implies it.
  const MAX_SIMPLIFY_PASSES = 4;
  for (let pass = 0; pass < MAX_SIMPLIFY_PASSES; pass++) {
    const lengthBefore = terms.length;
    const keyBefore = simplifyTermsKey(terms);

    // Pass 3: redundancy elimination + canonicalization
    // Remove redundant negations implied by positive terms
    // e.g., style(--variant: danger) implies NOT style(--variant: success)
    // and style(--variant: danger) implies style(--variant) (existence)
    terms = removeImpliedNegations(terms);
    terms = deduplicateTerms(terms);
    terms = mergeRanges(terms);
    terms = sortTerms(terms);

    // Pass 4: boolean-algebra reductions
    terms = applyAbsorption(terms, 'OR'); // A & (A | B) → A
    terms = applyPairReduction(terms, 'OR'); // (A | B) & (A | !B) → A

    // Pass 5: cross-level contradiction pruning
    // A & OR(!A & X, Y) → A & Y
    // For each OR child, prune branches that are impossible given the other
    // AND siblings. This catches dead branches left by exclusive negation.
    terms = pruneContradictedOrBranches(terms);

    // Re-check contradictions exposed by pruning before continuing.
    if (terms.length === 0) break;
    if (terms.length === 1) break;
    if (hasContradiction(terms)) {
      return falseCondition();
    }
    if (hasAttributeConflict(terms)) {
      return falseCondition();
    }

    // Stop once a full pass made no structural change.
    if (
      terms.length === lengthBefore &&
      simplifyTermsKey(terms) === keyBefore
    ) {
      break;
    }
  }

  if (terms.length === 0) {
    return trueCondition();
  }
  if (terms.length === 1) {
    return terms[0];
  }

  return {
    kind: 'compound',
    operator: 'AND',
    children: terms,
  };
}

// ============================================================================
// OR Simplification
// ============================================================================

function simplifyOr(children: ConditionNode[]): ConditionNode {
  let terms: ConditionNode[] = [];

  // ─── Pass 1: flatten + identity/annihilator ────────────────────────────
  // Flatten nested ORs, drop FALSE children, short-circuit on any TRUE.
  for (const child of children) {
    if (child.kind === 'true') {
      // OR with TRUE → TRUE
      return trueCondition();
    }
    if (child.kind === 'false') {
      // OR with FALSE → skip (identity)
      continue;
    }
    if (child.kind === 'compound' && child.operator === 'OR') {
      // Flatten nested OR
      terms.push(...child.children);
    } else {
      terms.push(child);
    }
  }

  // Empty → FALSE
  if (terms.length === 0) {
    return falseCondition();
  }

  // Single term → return it
  if (terms.length === 1) {
    return terms[0];
  }

  // ─── Pass 2: filter tautologies ────────────────────────────────────────
  // A | !A means the disjunction is always satisfied.
  if (hasTautology(terms)) {
    return trueCondition();
  }

  // ─── Pass 3: redundancy elimination + canonicalization ─────────────────

  // Deduplicate
  terms = deduplicateTerms(terms);

  // Sort for canonical form
  terms = sortTerms(terms);

  // ─── Pass 4: boolean-algebra reductions ────────────────────────────────

  // Apply absorption: A | (A & B) → A
  terms = applyAbsorption(terms, 'AND');

  // Apply complementary factoring: (A & B) | (A & !B) → A
  terms = applyPairReduction(terms, 'AND');

  if (terms.length === 0) {
    return falseCondition();
  }
  if (terms.length === 1) {
    return terms[0];
  }

  return {
    kind: 'compound',
    operator: 'OR',
    children: terms,
  };
}

// ============================================================================
// Contradiction Detection
// ============================================================================

/**
 * Check if any pair of terms has complementary negation (A and !A).
 * Used for both contradiction detection (in AND) and tautology detection (in OR),
 * since the underlying check is identical: the context determines the semantics.
 */
function hasComplementaryPair(terms: ConditionNode[]): boolean {
  const uniqueIds = new Set<string>();

  for (const term of terms) {
    if (term.kind !== 'state') continue;

    const id = term.uniqueId;
    const negatedId = term.negated ? id.slice(1) : `!${id}`;

    if (uniqueIds.has(negatedId)) {
      return true;
    }
    uniqueIds.add(id);
  }

  return false;
}

const hasContradiction = hasComplementaryPair;
const hasTautology = hasComplementaryPair;

// ============================================================================
// Range Contradiction Detection
// ============================================================================

/**
 * Effective bounds computed from conditions (including negated single-bound conditions)
 */
interface EffectiveBounds {
  lowerBound: number | null;
  lowerInclusive: boolean;
  upperBound: number | null;
  upperInclusive: boolean;
}

/**
 * Excluded range from a negated range condition
 */
interface ExcludedRange {
  lower: number;
  lowerInclusive: boolean;
  upper: number;
  upperInclusive: boolean;
}

/**
 * Check for range contradictions in media/container queries
 * e.g., @media(w < 400px) & @media(w > 800px) → FALSE
 *
 * Also handles negated conditions:
 * - Single-bound negations are inverted (not (w < 600px) → w >= 600px)
 * - Range negations create excluded ranges that are checked against positive bounds
 */
function hasRangeContradiction(terms: ConditionNode[]): boolean {
  // Group by dimension, separating positive and negated conditions
  const mediaByDim = new Map<
    string,
    { positive: MediaCondition[]; negated: MediaCondition[] }
  >();
  const containerByDim = new Map<
    string,
    { positive: ContainerCondition[]; negated: ContainerCondition[] }
  >();

  for (const term of terms) {
    if (term.kind !== 'state') continue;
    if (term.type !== 'media' && term.type !== 'container') continue;
    if (term.subtype !== 'dimension') continue;

    // Only bounds in the same unit can contradict each other.
    const unit = getRangeUnit(term);
    if (unit === null) continue;

    if (term.type === 'media') {
      const key = `${term.dimension || 'width'}|${unit}`;
      let group = mediaByDim.get(key);
      if (!group) {
        group = { positive: [], negated: [] };
        mediaByDim.set(key, group);
      }
      if (term.negated) {
        group.negated.push(term);
      } else {
        group.positive.push(term);
      }
    }

    if (term.type === 'container') {
      const key = `${term.containerName || '_'}:${term.dimension || 'width'}|${unit}`;
      let group = containerByDim.get(key);
      if (!group) {
        group = { positive: [], negated: [] };
        containerByDim.set(key, group);
      }
      if (term.negated) {
        group.negated.push(term);
      } else {
        group.positive.push(term);
      }
    }
  }

  // Check each dimension group for impossible ranges
  for (const group of mediaByDim.values()) {
    if (rangesAreImpossibleWithNegations(group.positive, group.negated)) {
      return true;
    }
  }

  for (const group of containerByDim.values()) {
    if (rangesAreImpossibleWithNegations(group.positive, group.negated)) {
      return true;
    }
  }

  return false;
}

/**
 * Check if conditions are impossible, including negated conditions.
 *
 * For negated single-bound conditions:
 *   not (w < 600px) → w >= 600px (inverted to lower bound)
 *   not (w >= 800px) → w < 800px (inverted to upper bound)
 *
 * For negated range conditions:
 *   not (400px <= w < 800px) → excludes [400, 800)
 *   If the effective bounds fall entirely within an excluded range, it's impossible.
 */
function rangesAreImpossibleWithNegations(
  positive: (MediaCondition | ContainerCondition)[],
  negated: (MediaCondition | ContainerCondition)[],
): boolean {
  // Start with bounds from positive conditions
  const bounds = computeEffectiveBounds(positive);

  // Apply inverted bounds from single-bound negated conditions
  // and collect excluded ranges from range negated conditions
  const excludedRanges: ExcludedRange[] = [];

  for (const cond of negated) {
    const hasLower = cond.lowerBound?.valueNumeric != null;
    const hasUpper = cond.upperBound?.valueNumeric != null;

    if (hasLower && hasUpper) {
      // Range negation: not (lower <= w < upper) excludes [lower, upper)
      excludedRanges.push({
        lower: cond.lowerBound!.valueNumeric!,
        lowerInclusive: cond.lowerBound!.inclusive,
        upper: cond.upperBound!.valueNumeric!,
        upperInclusive: cond.upperBound!.inclusive,
      });
    } else if (hasUpper) {
      // not (w < upper) → w >= upper (becomes lower bound)
      // not (w <= upper) → w > upper (becomes lower bound, exclusive)
      const value = cond.upperBound!.valueNumeric!;
      const inclusive = !cond.upperBound!.inclusive; // flip inclusivity

      if (bounds.lowerBound === null || value > bounds.lowerBound) {
        bounds.lowerBound = value;
        bounds.lowerInclusive = inclusive;
      } else if (value === bounds.lowerBound && !inclusive) {
        bounds.lowerInclusive = false;
      }
    } else if (hasLower) {
      // not (w >= lower) → w < lower (becomes upper bound)
      // not (w > lower) → w <= lower (becomes upper bound, inclusive)
      const value = cond.lowerBound!.valueNumeric!;
      const inclusive = !cond.lowerBound!.inclusive; // flip inclusivity

      if (bounds.upperBound === null || value < bounds.upperBound) {
        bounds.upperBound = value;
        bounds.upperInclusive = inclusive;
      } else if (value === bounds.upperBound && !inclusive) {
        bounds.upperInclusive = false;
      }
    }
  }

  // Check if effective bounds are impossible on their own
  if (bounds.lowerBound !== null && bounds.upperBound !== null) {
    if (bounds.lowerBound > bounds.upperBound) {
      return true;
    }
    if (
      bounds.lowerBound === bounds.upperBound &&
      (!bounds.lowerInclusive || !bounds.upperInclusive)
    ) {
      return true;
    }
  }

  // Check if effective bounds fall entirely within any excluded range
  if (
    bounds.lowerBound !== null &&
    bounds.upperBound !== null &&
    excludedRanges.length > 0
  ) {
    for (const excluded of excludedRanges) {
      if (boundsWithinExcludedRange(bounds, excluded)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Compute effective bounds from positive (non-negated) conditions
 */
function computeEffectiveBounds(
  conditions: (MediaCondition | ContainerCondition)[],
): EffectiveBounds {
  let lowerBound: number | null = null;
  let lowerInclusive = false;
  let upperBound: number | null = null;
  let upperInclusive = false;

  for (const cond of conditions) {
    if (cond.lowerBound?.valueNumeric != null) {
      const value = cond.lowerBound.valueNumeric;
      const inclusive = cond.lowerBound.inclusive;

      if (lowerBound === null || value > lowerBound) {
        lowerBound = value;
        lowerInclusive = inclusive;
      } else if (value === lowerBound && !inclusive) {
        lowerInclusive = false;
      }
    }

    if (cond.upperBound?.valueNumeric != null) {
      const value = cond.upperBound.valueNumeric;
      const inclusive = cond.upperBound.inclusive;

      if (upperBound === null || value < upperBound) {
        upperBound = value;
        upperInclusive = inclusive;
      } else if (value === upperBound && !inclusive) {
        upperInclusive = false;
      }
    }
  }

  return { lowerBound, lowerInclusive, upperBound, upperInclusive };
}

/**
 * Check if effective bounds fall entirely within an excluded range.
 *
 * For example:
 *   Effective: [400, 800)
 *   Excluded:  [400, 800)
 *   → bounds fall entirely within excluded range → impossible
 */
function boundsWithinExcludedRange(
  bounds: EffectiveBounds,
  excluded: ExcludedRange,
): boolean {
  if (bounds.lowerBound === null || bounds.upperBound === null) {
    return false;
  }

  // Check if bounds.lower >= excluded.lower
  let lowerOk = false;
  if (bounds.lowerBound > excluded.lower) {
    lowerOk = true;
  } else if (bounds.lowerBound === excluded.lower) {
    // If excluded includes lower, and bounds includes or excludes lower, it's within
    // If excluded excludes lower, bounds must also exclude it to be within
    lowerOk = excluded.lowerInclusive || !bounds.lowerInclusive;
  }

  // Check if bounds.upper <= excluded.upper
  let upperOk = false;
  if (bounds.upperBound < excluded.upper) {
    upperOk = true;
  } else if (bounds.upperBound === excluded.upper) {
    // If excluded includes upper, and bounds includes or excludes upper, it's within
    // If excluded excludes upper, bounds must also exclude it to be within
    upperOk = excluded.upperInclusive || !bounds.upperInclusive;
  }

  return lowerOk && upperOk;
}

// ============================================================================
// Attribute Conflict Detection
// ============================================================================

/**
 * Check for attribute value conflicts
 * e.g., [data-theme="dark"] & [data-theme="light"] → FALSE
 * e.g., [data-theme="dark"] & ![data-theme] → FALSE
 */
/**
 * Generic value-conflict checker for grouped conditions.
 *
 * Groups terms by a key, splits into positive/negated, then checks:
 *   1. Multiple distinct positive values → conflict
 *   2. Positive value + negated existence (value === undefined) → conflict
 *   3. Positive value + negated same value → conflict
 */
function hasGroupedValueConflict<T extends { negated: boolean }>(
  terms: ConditionNode[],
  match: (term: ConditionNode) => T | null,
  groupKey: (term: T) => string,
  getValue: (term: T) => string | undefined,
): boolean {
  const groups = new Map<string, { positive: T[]; negated: T[] }>();

  for (const term of terms) {
    const matched = match(term);
    if (!matched) continue;

    const key = groupKey(matched);
    let group = groups.get(key);
    if (!group) {
      group = { positive: [], negated: [] };
      groups.set(key, group);
    }

    if (matched.negated) {
      group.negated.push(matched);
    } else {
      group.positive.push(matched);
    }
  }

  for (const [, group] of groups) {
    const positiveValues = group.positive
      .map(getValue)
      .filter((v) => v !== undefined);
    if (new Set(positiveValues).size > 1) return true;

    const hasPositiveValue = positiveValues.length > 0;
    const hasNegatedExistence = group.negated.some(
      (t) => getValue(t) === undefined,
    );
    if (hasPositiveValue && hasNegatedExistence) return true;

    for (const pos of group.positive) {
      const posVal = getValue(pos);
      if (posVal !== undefined) {
        for (const neg of group.negated) {
          if (getValue(neg) === posVal) return true;
        }
      }
    }
  }

  return false;
}

function hasAttributeConflict(terms: ConditionNode[]): boolean {
  // Top-level modifiers: `schema=dark & schema=light`.
  if (
    hasGroupedValueConflict<ModifierCondition>(
      terms,
      (t) => (t.kind === 'state' && t.type === 'modifier' ? t : null),
      (t) => t.attribute,
      (t) => t.value,
    )
  ) {
    return true;
  }

  // @root scope (single :root element):
  // `@root(schema=dark) & @root(schema=light)` cannot match anything because
  // there is only one document root.
  if (hasNestedModifierConflict(terms, 'root')) return true;

  // @own scope (single sub-element / styled element under `&`):
  // `@own(schema=dark) & @own(schema=light)` is impossible for the same
  // reason — both refer to the same element.
  if (hasNestedModifierConflict(terms, 'own')) return true;

  // NOTE: @parent is intentionally NOT checked. Different ancestor elements
  // can hold different attribute values, so two `@parent(schema=...)` calls
  // can both match (different ancestors), even when the values differ.

  return false;
}

/**
 * Collect modifier conditions inside non-negated state wrappers of `kind`
 * and check for the same value-conflict pattern as the top-level pass.
 *
 * Modifiers from multiple sibling wrappers are combined — both wrappers
 * scope to the same element (one :root, one own scope), so an attribute
 * conflict across wrappers is still impossible.
 */
function hasNestedModifierConflict(
  terms: ConditionNode[],
  wrapperType: 'root' | 'own',
): boolean {
  const innerTerms: ConditionNode[] = [];
  for (const term of terms) {
    if (term.kind === 'state' && term.type === wrapperType && !term.negated) {
      flattenAndIntoArray(
        (term as RootCondition | OwnCondition).innerCondition,
        innerTerms,
      );
    }
  }
  if (innerTerms.length < 2) return false;
  return hasGroupedValueConflict<ModifierCondition>(
    innerTerms,
    (t) => (t.kind === 'state' && t.type === 'modifier' ? t : null),
    (t) => t.attribute,
    (t) => t.value,
  );
}

/**
 * Flatten a top-level AND tree into a flat list of conjuncts. Non-AND nodes
 * are pushed as-is.
 */
function flattenAndIntoArray(node: ConditionNode, into: ConditionNode[]): void {
  if (node.kind === 'compound' && node.operator === 'AND') {
    for (const child of node.children) flattenAndIntoArray(child, into);
  } else {
    into.push(node);
  }
}

function hasContainerStyleConflict(terms: ConditionNode[]): boolean {
  return hasGroupedValueConflict<ContainerCondition>(
    terms,
    (t) =>
      t.kind === 'state' && t.type === 'container' && t.subtype === 'style'
        ? t
        : null,
    (t) => `${t.containerName || '_'}:${t.property}`,
    (t) => t.propertyValue,
  );
}

// ============================================================================
// Implied Negation Removal
// ============================================================================

/**
 * Remove negations that are implied by positive terms.
 *
 * Key optimizations:
 * 1. style(--variant: danger) implies NOT style(--variant: success)
 *    → If we have style(--variant: danger) & not style(--variant: success),
 *      the negation is redundant and can be removed.
 *
 * 2. [data-theme="dark"] implies NOT [data-theme="light"]
 *    → Same logic for attribute selectors.
 *
 * This produces cleaner CSS:
 *   Before: @container style(--variant: danger) and (not style(--variant: success))
 *   After:  @container style(--variant: danger)
 */
/**
 * Collect positive values from terms and build a "is this negation implied?" check.
 *
 * A negation is implied (redundant) when a positive term for the same group
 * already pins a specific value, making "NOT other-value" obvious.
 * e.g. style(--variant: danger) implies NOT style(--variant: success).
 */
function buildImpliedNegationCheck(
  terms: ConditionNode[],
): (term: ConditionNode) => boolean {
  const positiveValues = new Map<string, string>();
  const negatedBooleanAttrs = new Set<string>();

  for (const term of terms) {
    if (term.kind !== 'state') continue;

    if (!term.negated) {
      if (term.type === 'container' && term.subtype === 'style') {
        if (term.propertyValue !== undefined) {
          positiveValues.set(
            `c:${term.containerName || '_'}:${term.property}`,
            term.propertyValue,
          );
        }
      } else if (term.type === 'modifier' && term.value !== undefined) {
        positiveValues.set(`m:${term.attribute}`, term.value);
      }
    } else {
      // NOT [data-attr] (boolean negation) implies NOT [data-attr="val"]
      if (term.type === 'modifier' && term.value === undefined) {
        negatedBooleanAttrs.add(term.attribute);
      }
    }
  }

  return (term: ConditionNode): boolean => {
    if (term.kind !== 'state' || !term.negated) return false;

    if (term.type === 'container' && term.subtype === 'style') {
      if (term.propertyValue === undefined) return false;
      const pos = positiveValues.get(
        `c:${term.containerName || '_'}:${term.property}`,
      );
      return pos !== undefined && term.propertyValue !== pos;
    }

    if (term.type === 'modifier' && term.value !== undefined) {
      // :not([data-attr]) already present → :not([data-attr="val"]) is redundant
      if (negatedBooleanAttrs.has(term.attribute)) return true;
      const pos = positiveValues.get(`m:${term.attribute}`);
      return pos !== undefined && term.value !== pos;
    }

    return false;
  };
}

function removeImpliedNegations(terms: ConditionNode[]): ConditionNode[] {
  const isImplied = buildImpliedNegationCheck(terms);
  return terms.filter((t) => !isImplied(t));
}

// ============================================================================
// Deduplication
// ============================================================================

/**
 * Build a stable, order-insensitive key for a list of AND terms.
 * Used to detect fixpoint convergence in `simplifyAnd`.
 */
function simplifyTermsKey(terms: ConditionNode[]): string {
  return terms
    .map((t) => getConditionUniqueId(t))
    .sort()
    .join('&');
}

function deduplicateTerms(terms: ConditionNode[]): ConditionNode[] {
  const seen = new Set<string>();
  const result: ConditionNode[] = [];

  for (const term of terms) {
    const id = getConditionUniqueId(term);
    if (!seen.has(id)) {
      seen.add(id);
      result.push(term);
    }
  }

  return result;
}

// ============================================================================
// Range Merging
// ============================================================================

interface RangeBounds {
  lowerBound?: NumericBound;
  upperBound?: NumericBound;
}

/**
 * The bounds a dimension term lets through. A negated single bound is the
 * opposite bound: `not (w >= 640px)` is `w < 640px`, and `not (w < 480px)`
 * is `w >= 480px`. A negated range excludes a band, which no one range can
 * say, so it gives null and stays a term of its own, as does any negation
 * when `withNegations` is off.
 */
function allowedBounds(
  term: MediaCondition | ContainerCondition,
  withNegations: boolean,
): RangeBounds | null {
  if (!term.negated) {
    return { lowerBound: term.lowerBound, upperBound: term.upperBound };
  }
  if (!withNegations) return null;
  if (term.lowerBound && term.upperBound) return null;
  if (term.lowerBound) {
    return {
      upperBound: { ...term.lowerBound, inclusive: !term.lowerBound.inclusive },
    };
  }
  if (term.upperBound) {
    return {
      lowerBound: { ...term.upperBound, inclusive: !term.upperBound.inclusive },
    };
  }
  return null;
}

/**
 * Merge the range conditions on one dimension, in one unit, into one range:
 *
 *   @media(w >= 400px) & @media(w <= 800px) → @media(400px <= w <= 800px)
 *
 * With `withNegations`, a negated single bound merges too, as the opposite
 * bound: `not @(w >= 640px) & @(w >= 480px)` → `@(480px <= w < 640px)`. The
 * simplifier leaves negations alone: the exclusive pass and the boolean
 * reductions find a term's complement by its id, and a merged range would
 * hide it. Materialization merges them, once that algebra is done.
 *
 * A term with nothing to merge with is kept as it is.
 */
export function mergeRanges(
  terms: ConditionNode[],
  withNegations = false,
): ConditionNode[] {
  const groups = new Map<
    string,
    {
      base: MediaCondition | ContainerCondition;
      ranges: RangeBounds[];
      indices: number[];
    }
  >();

  terms.forEach((term, index) => {
    if (term.kind !== 'state') return;
    if (term.type !== 'media' && term.type !== 'container') return;
    if (term.subtype !== 'dimension') return;

    // Only bounds in the same unit can be tightened into one range; the
    // others stay as separate terms.
    const unit = getRangeUnit(term);
    if (unit === null) return;

    const range = allowedBounds(term, withNegations);
    if (!range) return;

    const dimension = term.dimension || 'width';
    const key =
      term.type === 'media'
        ? `media|${dimension}|${unit}`
        : `container|${term.containerName || '_'}|${dimension}|${unit}`;

    let group = groups.get(key);
    if (!group) {
      group = { base: term, ranges: [], indices: [] };
      groups.set(key, group);
    }
    group.ranges.push(range);
    group.indices.push(index);
  });

  const indicesToRemove = new Set<number>();
  const mergedTerms: ConditionNode[] = [];

  for (const group of groups.values()) {
    if (group.ranges.length < 2) continue;

    group.indices.forEach((i) => indicesToRemove.add(i));
    mergedTerms.push(mergeDimensionRanges(group.base, group.ranges));
  }

  if (mergedTerms.length === 0) return terms;

  const result = terms.filter((_, index) => !indicesToRemove.has(index));
  result.push(...mergedTerms);

  return result;
}

/**
 * Tighten bounds by picking the most restrictive lower and upper bounds.
 * On equal values the exclusive bound is the stricter one: `w > 480px`
 * over `w >= 480px`.
 */
function tightenBounds(ranges: RangeBounds[]): RangeBounds {
  let lowerBound: NumericBound | undefined;
  let upperBound: NumericBound | undefined;

  for (const range of ranges) {
    if (range.lowerBound && isStricterBound(range.lowerBound, lowerBound, 1)) {
      lowerBound = range.lowerBound;
    }
    if (range.upperBound && isStricterBound(range.upperBound, upperBound, -1)) {
      upperBound = range.upperBound;
    }
  }

  return { lowerBound, upperBound };
}

/**
 * Whether `bound` lets less through than `current`. `direction` is 1 for a
 * lower bound (a higher value is stricter) and -1 for an upper bound.
 */
function isStricterBound(
  bound: NumericBound,
  current: NumericBound | undefined,
  direction: 1 | -1,
): boolean {
  if (!current) return true;

  const value = bound.valueNumeric ?? -direction * Infinity;
  const currentValue = current.valueNumeric ?? -direction * Infinity;

  if (value !== currentValue) return (value - currentValue) * direction > 0;

  return !bound.inclusive && current.inclusive;
}

function appendBoundsToUniqueId(
  parts: string[],
  lowerBound?: NumericBound,
  upperBound?: NumericBound,
): void {
  if (lowerBound) {
    parts.push(lowerBound.inclusive ? '>=' : '>');
    parts.push(lowerBound.value);
  }
  if (upperBound) {
    parts.push(upperBound.inclusive ? '<=' : '<');
    parts.push(upperBound.value);
  }
}

/** One positive range on `base`'s dimension, from the tightest of `ranges`. */
function mergeDimensionRanges<T extends MediaCondition | ContainerCondition>(
  base: T,
  ranges: RangeBounds[],
): T {
  const { lowerBound, upperBound } = tightenBounds(ranges);
  const dimension = base.dimension || 'width';

  const parts =
    base.type === 'media'
      ? ['media', 'dim', dimension]
      : ['container', 'dim', base.containerName || '_', dimension];
  appendBoundsToUniqueId(parts, lowerBound, upperBound);

  return {
    ...base,
    negated: false,
    raw: buildMergedRaw(dimension, lowerBound, upperBound),
    uniqueId: parts.join(':'),
    lowerBound,
    upperBound,
  };
}

function buildMergedRaw(
  dimension: string,
  lowerBound?: NumericBound,
  upperBound?: NumericBound,
): string {
  return lowerBound || upperBound
    ? `@media${buildDimensionCondition(dimension, lowerBound, upperBound)}`
    : '@media()';
}

// ============================================================================
// Complementary Factoring / Consensus Resolution
// ============================================================================

/**
 * Apply either side of the same Boolean reduction:
 *
 * - Complementary factoring: (A & B) | (A & !B) → A
 * - Consensus/resolution: (A | B) & (A | !B) → A
 *
 * This is applied iteratively until no more reductions are possible,
 * since one reduction can expose another.
 */
function applyPairReduction(
  terms: ConditionNode[],
  childOperator: 'AND' | 'OR',
): ConditionNode[] {
  let changed = true;

  while (changed) {
    changed = false;

    for (let i = 0; i < terms.length; i++) {
      const a = terms[i];
      if (a.kind !== 'compound' || a.operator !== childOperator) continue;

      for (let j = i + 1; j < terms.length; j++) {
        const b = terms[j];
        if (b.kind !== 'compound' || b.operator !== childOperator) continue;

        const reduced = tryReducePair(a.children, b.children, childOperator);
        if (reduced) {
          const replacement = simplifyInner(reduced);
          terms = [
            ...terms.slice(0, i),
            ...terms.slice(i + 1, j),
            ...terms.slice(j + 1),
            replacement,
          ];
          changed = true;
          break;
        }
      }

      if (changed) break;
    }
  }

  return terms;
}

/**
 * Reduce a pair of compound child lists using complementary terms.
 *
 * `childOperator` is the operator inside each term. The remaining parts
 * must collapse under the opposite operator, leaving only their shared
 * children.
 */
function tryReducePair(
  aChildren: ConditionNode[],
  bChildren: ConditionNode[],
  childOperator: 'AND' | 'OR',
): ConditionNode | null {
  const aIds = aChildren.map((c) => getConditionUniqueId(c));
  const bIds = bChildren.map((c) => getConditionUniqueId(c));
  const aIdSet = new Set(aIds);
  const bIdSet = new Set(bIds);

  // Extract common children (present in both by uniqueId)
  const common: ConditionNode[] = [];
  const restAChildren: ConditionNode[] = [];
  for (let i = 0; i < aIds.length; i++) {
    if (bIdSet.has(aIds[i])) {
      common.push(aChildren[i]);
    } else {
      restAChildren.push(aChildren[i]);
    }
  }

  const restBChildren: ConditionNode[] = [];
  for (let i = 0; i < bIds.length; i++) {
    if (!aIdSet.has(bIds[i])) {
      restBChildren.push(bChildren[i]);
    }
  }

  // Must have at least one common child and differing parts on both sides
  if (common.length === 0) return null;
  if (restAChildren.length === 0 && restBChildren.length === 0) return null;

  const combine = childOperator === 'AND' ? and : or;
  const identity = childOperator === 'AND' ? trueCondition() : falseCondition();
  const restA =
    restAChildren.length === 0
      ? identity
      : restAChildren.length === 1
        ? restAChildren[0]
        : combine(...restAChildren);
  const restB =
    restBChildren.length === 0
      ? identity
      : restBChildren.length === 1
        ? restBChildren[0]
        : combine(...restBChildren);
  const expectedKind = childOperator === 'AND' ? 'true' : 'false';

  // Factoring checks restA | restB → TRUE; resolution checks
  // restA & restB → FALSE.
  const combined = simplifyInner({
    kind: 'compound',
    operator: childOperator === 'AND' ? 'OR' : 'AND',
    children: [restA, restB],
  });

  if (combined.kind !== expectedKind) {
    // Direct complement check for compound conditions.
    // Leaf-level contradiction/tautology checks can miss complements that
    // expand via De Morgan into structurally different trees.
    const simplifiedRestB = simplifyInner(restB);
    const negRestA = simplifyInner(not(restA));

    if (
      getConditionUniqueId(negRestA) !== getConditionUniqueId(simplifiedRestB)
    ) {
      return null;
    }
  }

  return common.length === 1 ? common[0] : combine(...common);
}

// ============================================================================
// Sorting
// ============================================================================

function sortTerms(terms: ConditionNode[]): ConditionNode[] {
  const withIds = terms.map((t) => [getConditionUniqueId(t), t] as const);
  withIds.sort((a, b) => a[0].localeCompare(b[0]));
  return withIds.map(([, t]) => t);
}

// ============================================================================
// Absorption
// ============================================================================

/**
 * Apply the absorption law: removes compound terms that are absorbed by
 * another term already present (simple or compound).
 *
 * For AND context: A & (A | B) → A  (absorbs OR compounds)
 * For OR  context: A | (A & B) → A  (absorbs AND compounds)
 *
 * After flattening, a compound A = OR(X, Y) becomes [X, Y, ...] in the
 * outer OR. A child AND(A, B) = AND(OR(X, Y), B) still references the
 * original un-flattened compound. We reconstruct possible compound
 * absorbers from the flattened terms so absorption works across nesting.
 */
function applyAbsorption(
  terms: ConditionNode[],
  absorbedOperator: 'OR' | 'AND',
): ConditionNode[] {
  // Collect IDs of ALL top-level terms as potential absorbers.
  const absorberIds = new Set<string>();
  for (const term of terms) {
    absorberIds.add(getConditionUniqueId(term));
  }

  // Reconstruct compound absorbers: if all children of a compound node
  // (found inside an absorbable term) are themselves absorbers, then
  // that compound is also an absorber. This handles the case where
  // A = OR(X, Y) was flattened into [X, Y, ...] at the top level,
  // but appears un-flattened as a child of AND(A, B).
  let changed = true;
  while (changed) {
    changed = false;
    for (const term of terms) {
      if (term.kind !== 'compound' || term.operator !== absorbedOperator) {
        continue;
      }
      for (const child of term.children) {
        if (child.kind !== 'compound') continue;
        const childId = getConditionUniqueId(child);
        if (absorberIds.has(childId)) continue;
        if (
          child.children.every((c) => absorberIds.has(getConditionUniqueId(c)))
        ) {
          absorberIds.add(childId);
          changed = true;
        }
      }
    }
  }

  return terms.filter((term) => {
    if (term.kind === 'compound' && term.operator === absorbedOperator) {
      for (const child of term.children) {
        if (absorberIds.has(getConditionUniqueId(child))) {
          return false;
        }
      }
    }
    return true;
  });
}

// ============================================================================
// Cross-level Contradiction Pruning
// ============================================================================

const relationKeysCache = new WeakMap<ConditionNode, readonly string[]>();

/**
 * What a condition tests, as keys. Two conditions with no key in common are
 * independent: no rule in this file can contradict one with the other, or
 * simplify one by the other.
 *
 * A key is as coarse as the widest check that reads the state: modifiers
 * relate by attribute (`theme=dark` and `theme=light`), `@root` and `@own`
 * states by what they wrap (each has one element, so its attributes are
 * compared), and media and container states by type (ranges are compared).
 * Any other state relates only to itself and its negation. That includes
 * `@parent`: two of them can match different ancestors.
 */
function relationKeys(node: ConditionNode): readonly string[] {
  let keys = relationKeysCache.get(node);
  if (keys) return keys;

  if (node.kind === 'compound') {
    const all = new Set<string>();
    for (const child of node.children) {
      for (const key of relationKeys(child)) all.add(key);
    }
    keys = [...all];
  } else if (node.kind !== 'state') {
    keys = [];
  } else if (node.type === 'modifier') {
    keys = [`m:${node.attribute}`];
  } else if (node.type === 'media' || node.type === 'container') {
    keys = [node.type];
  } else if (node.type === 'root' || node.type === 'own') {
    keys = relationKeys(node.innerCondition).map((k) => `${node.type}:${k}`);
  } else {
    keys = [node.negated ? node.uniqueId.slice(1) : node.uniqueId];
  }

  relationKeysCache.set(node, keys);
  return keys;
}

/**
 * Split the terms of an AND into groups of related terms: two terms share a
 * group when a chain of shared relation keys links them. Returns each term's
 * group id.
 */
function groupRelatedTerms(terms: ConditionNode[]): number[] {
  const group = terms.map((_, index) => index);
  const find = (index: number): number => {
    while (group[index] !== index) {
      group[index] = group[group[index]];
      index = group[index];
    }
    return index;
  };
  const firstWithKey = new Map<string, number>();

  for (let i = 0; i < terms.length; i++) {
    for (const key of relationKeys(terms[i])) {
      const first = firstWithKey.get(key);
      if (first === undefined) firstWithKey.set(key, i);
      else group[find(i)] = find(first);
    }
  }

  return terms.map((_, index) => find(index));
}

/**
 * How deep pruning tests may nest. Simplifying the AND of a test prunes the ORs
 * in it with tests of their own. Without a bound, that is exponential in the
 * number of related ORs. A branch the bound keeps never matches, so it only
 * makes the CSS longer.
 */
const MAX_PRUNE_DEPTH = 2;
let pruneDepth = 0;

/** Whether an AND of `terms` can hold, as far as the simplifier can tell. */
function canHoldTogether(terms: ConditionNode[]): boolean {
  pruneDepth++;
  try {
    return (
      simplifyInner({ kind: 'compound', operator: 'AND', children: terms })
        .kind !== 'false'
    );
  } finally {
    pruneDepth--;
  }
}

/**
 * For each OR child of an AND, prune branches that are impossible
 * given the other AND siblings.
 *
 * Example: A & OR(!A & X, Y) → A & Y
 *
 * This catches dead OR branches left by exclusive negation (Stage 2b)
 * where `NOT(combined)` introduces branches contradicting flat siblings.
 */
function pruneContradictedOrBranches(terms: ConditionNode[]): ConditionNode[] {
  if (pruneDepth === MAX_PRUNE_DEPTH) return terms;

  const hasOr = terms.some((t) => t.kind === 'compound' && t.operator === 'OR');
  if (!hasOr) return terms;

  let changed = false;
  const result: ConditionNode[] = [];
  const groups = groupRelatedTerms(terms);

  for (let i = 0; i < terms.length; i++) {
    const term = terms[i];
    if (term.kind !== 'compound' || term.operator !== 'OR') {
      result.push(term);
      continue;
    }

    // Gather the siblings that can contradict a branch: the ones related to
    // this OR. Testing against the unrelated ones too would re-simplify
    // their ORs once per branch, which is exponential in the number of ORs.
    const siblings: ConditionNode[] = [];
    for (let j = 0; j < terms.length; j++) {
      if (j !== i && groups[j] === groups[i]) siblings.push(terms[j]);
    }

    // Nothing is related: every branch stands.
    if (siblings.length === 0) {
      result.push(term);
      continue;
    }

    const surviving = term.children.filter((branch) =>
      canHoldTogether([branch, ...siblings]),
    );

    if (surviving.length === term.children.length) {
      result.push(term);
    } else if (surviving.length === 0) {
      return [falseCondition()];
    } else {
      changed = true;
      if (surviving.length === 1) {
        result.push(surviving[0]);
      } else {
        result.push({
          kind: 'compound',
          operator: 'OR',
          children: surviving,
        });
      }
    }
  }

  if (!changed) return terms;

  // Re-flatten after pruning may have unwrapped single-branch ORs
  const flattened: ConditionNode[] = [];
  for (const term of result) {
    if (term.kind === 'compound' && term.operator === 'AND') {
      flattened.push(...term.children);
    } else {
      flattened.push(term);
    }
  }

  return flattened;
}

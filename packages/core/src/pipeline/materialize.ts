/**
 * CSS Materialization
 *
 * Converts condition trees into CSS selectors and at-rules.
 * This is the final stage that produces actual CSS output.
 */

import { Lru } from '../parser/lru';

import type {
  ConditionNode,
  ContainerCondition,
  MediaCondition,
  ModifierCondition,
  PseudoCondition,
  StateCondition,
  SupportsCondition,
} from './conditions';
import {
  and,
  buildDimensionCondition,
  getConditionUniqueId,
  isCompoundCondition,
  not,
} from './conditions';
import { mergeRanges, simplifyCondition } from './simplify';
import {
  dedupeContainerConditions,
  dedupeMediaConditions,
  dedupeSupportsConditions,
  hasContainerStyleContradiction,
  hasMediaContradiction,
  hasSupportsContradiction,
} from './materialize-contradictions';
import type {
  CSSComponents,
  ParentGroup,
  ParsedContainerCondition,
  ParsedMediaCondition,
  ParsedModifierCondition,
  ParsedPseudoCondition,
  ParsedSelectorCondition,
  ParsedSupportsCondition,
  SelectorGroup,
  SelectorVariant,
} from './materialize-types';

// ============================================================================
// Caching
// ============================================================================

const conditionCache = new Lru<string, CSSComponents>(3000);

// ============================================================================
// Main Functions
// ============================================================================

/**
 * Convert a condition tree to CSS components
 */
export function conditionToCSS(node: ConditionNode): CSSComponents {
  // Check cache
  const key = getConditionUniqueId(node);
  const cached = conditionCache.get(key);
  if (cached) {
    return cached;
  }

  const result = conditionToCSSInner(node);

  // `!@starting` has no CSS. It only had to rule out variants with `@starting`.
  if (result.variants.some((v) => v.startingStyle === false)) {
    result.variants = dedupeVariants(
      result.variants.map((v) => ({
        ...v,
        startingStyle: v.startingStyle || undefined,
      })),
    );
  }

  // Cache result
  conditionCache.set(key, result);

  return result;
}

/**
 * Clear the condition cache (for testing)
 */
export function clearConditionCache(): void {
  conditionCache.clear();
}

// ============================================================================
// Inner Implementation
// ============================================================================

function emptyVariant(): SelectorVariant {
  return {
    modifierConditions: [],
    pseudoConditions: [],
    selectorGroups: [],
    ownGroups: [],
    mediaConditions: [],
    containerConditions: [],
    supportsConditions: [],
    rootGroups: [],
    parentGroups: [],
    startingStyle: undefined,
  };
}

function conditionToCSSInner(node: ConditionNode): CSSComponents {
  // Base case: TRUE condition - single empty variant (matches everything)
  if (node.kind === 'true') {
    return {
      variants: [emptyVariant()],
      isImpossible: false,
    };
  }

  // Base case: FALSE condition - no variants (matches nothing)
  if (node.kind === 'false') {
    return {
      variants: [],
      isImpossible: true,
    };
  }

  // State condition
  if (node.kind === 'state') {
    return stateToCSS(node);
  }

  // Compound condition
  if (node.kind === 'compound') {
    if (node.operator === 'AND') {
      return andToCSS(node.children);
    } else {
      return orToCSS(node.children);
    }
  }

  // Fallback - single empty variant
  return {
    variants: [emptyVariant()],
    isImpossible: false,
  };
}

/**
 * Convert a state condition to CSS
 */
function stateToCSS(state: StateCondition): CSSComponents {
  switch (state.type) {
    case 'media': {
      const mediaResults = mediaToParsed(state);
      const variants = mediaResults.map((mediaCond) => {
        const v = emptyVariant();
        v.mediaConditions.push(mediaCond);
        return v;
      });
      return { variants, isImpossible: false };
    }

    case 'root':
      return innerConditionToVariants(
        state.innerCondition,
        state.negated ?? false,
        'rootGroups',
      );

    case 'parent':
      return innerConditionToVariants(
        state.innerCondition,
        state.negated ?? false,
        'parentGroups',
        state.direct,
      );

    case 'own':
      return innerConditionToVariants(
        state.innerCondition,
        state.negated ?? false,
        'ownGroups',
      );

    case 'modifier': {
      const v = emptyVariant();
      v.modifierConditions.push(modifierToParsed(state));
      return { variants: [v], isImpossible: false };
    }

    case 'pseudo': {
      const v = emptyVariant();
      v.pseudoConditions.push(pseudoToParsed(state));
      return { variants: [v], isImpossible: false };
    }

    case 'container': {
      const v = emptyVariant();
      v.containerConditions.push(containerToParsed(state));
      return { variants: [v], isImpossible: false };
    }

    case 'supports': {
      const v = emptyVariant();
      v.supportsConditions.push(supportsToParsed(state));
      return { variants: [v], isImpossible: false };
    }

    case 'starting': {
      const v = emptyVariant();
      v.startingStyle = !state.negated;
      return { variants: [v], isImpossible: false };
    }
  }
}

/**
 * Convert modifier condition to parsed structure
 */
function modifierToParsed(state: ModifierCondition): ParsedModifierCondition {
  return {
    attribute: state.attribute,
    value: state.value,
    operator: state.operator,
    negated: state.negated ?? false,
  };
}

/**
 * Convert parsed modifier to CSS selector string (for final output)
 */
function modifierToCSS(mod: ParsedModifierCondition): string {
  let selector: string;

  if (mod.value !== undefined) {
    // Value attribute: [data-attr="value"]
    const op = mod.operator || '=';
    selector = `[${mod.attribute}${op}"${mod.value}"]`;
  } else {
    // Boolean attribute: [data-attr]
    selector = `[${mod.attribute}]`;
  }

  if (mod.negated) {
    return `:not(${selector})`;
  }
  return selector;
}

/**
 * Convert pseudo condition to parsed structure
 */
function pseudoToParsed(state: PseudoCondition): ParsedPseudoCondition {
  return {
    pseudo: state.pseudo,
    negated: state.negated ?? false,
  };
}

/**
 * Convert parsed pseudo to CSS selector string (for final output).
 *
 * :not() is normalized to negated :is() at parse time, so pseudo.pseudo
 * never starts with ':not(' here. When negated:
 * - :is(X) → :not(X)     (unwrap :is)
 * - :where(X) → :not(X)  (unwrap :where)
 * - :has(X) → :not(:has(X))
 * - other → :not(other)
 *
 * When not negated, single-argument :is()/:where() is unwrapped when the
 * inner content is a simple compound selector that can safely append to
 * the base selector (this happens after double-negation of :not()).
 */
export function pseudoToCSS(pseudo: ParsedPseudoCondition): string {
  const p = pseudo.pseudo;

  if (pseudo.negated) {
    if (p.startsWith(':is(') || p.startsWith(':where(')) {
      return `:not(${p.slice(p.indexOf('(') + 1, -1)})`;
    }
    return `:not(${p})`;
  }

  if ((p.startsWith(':is(') || p.startsWith(':where(')) && !p.includes(',')) {
    const inner = p.slice(p.indexOf('(') + 1, -1);
    const ch = inner[0];

    // Only unwrap when the inner content is a simple compound selector:
    // must start with a compoundable character and contain no whitespace
    // (whitespace implies combinators like `>`, `+`, `~`, or descendant).
    if (
      (ch === ':' || ch === '.' || ch === '[' || ch === '#') &&
      !/\s/.test(inner)
    ) {
      return inner;
    }
  }

  return p;
}

/**
 * Convert media condition to parsed structure(s)
 * Returns an array because negated ranges produce OR branches (two separate conditions)
 */
function mediaToParsed(state: MediaCondition): ParsedMediaCondition[] {
  if (state.subtype === 'type') {
    // @media:print → @media print (or @media not print)
    const mediaType = state.mediaType || 'all';
    return [
      {
        subtype: 'type',
        negated: state.negated ?? false,
        condition: mediaType,
        mediaType: state.mediaType,
      },
    ];
  } else if (state.subtype === 'feature') {
    // @media(prefers-contrast: high) → @media (prefers-contrast: high)
    let condition: string;
    if (state.featureValue) {
      condition = `(${state.feature}: ${state.featureValue})`;
    } else {
      condition = `(${state.feature})`;
    }
    return [
      {
        subtype: 'feature',
        negated: state.negated ?? false,
        condition,
        feature: state.feature,
        featureValue: state.featureValue,
      },
    ];
  } else {
    // Dimension query - negation is handled by inverting the condition
    // because "not (width < x)" doesn't work reliably in browsers
    return dimensionToMediaParsed(
      state.dimension || 'width',
      state.lowerBound,
      state.upperBound,
      state.negated ?? false,
    );
  }
}

/**
 * Convert dimension bounds to parsed media condition(s)
 * Uses CSS Media Queries Level 4 `not (condition)` syntax for negation.
 */
function dimensionToMediaParsed(
  dimension: 'width' | 'height' | 'inline-size' | 'block-size',
  lowerBound?: {
    value: string;
    valueNumeric: number | null;
    inclusive: boolean;
  },
  upperBound?: {
    value: string;
    valueNumeric: number | null;
    inclusive: boolean;
  },
  negated?: boolean,
): ParsedMediaCondition[] {
  // For negation, we use CSS `not (condition)` syntax in buildAtRulesFromVariant
  return [
    {
      subtype: 'dimension',
      negated: negated ?? false,
      condition: buildDimensionCondition(dimension, lowerBound, upperBound),
      dimension,
      lowerBound,
      upperBound,
    },
  ];
}

/**
 * Convert container condition to parsed structure
 * This enables structured analysis for contradiction detection and condition combining
 */
function containerToParsed(
  state: ContainerCondition,
): ParsedContainerCondition {
  let condition: string;

  if (state.subtype === 'style') {
    // Style query: style(--prop: value)
    condition =
      state.propertyValue === undefined
        ? `style(--${state.property})`
        : `style(--${state.property}: ${state.propertyValue})`;
  } else if (state.subtype === 'raw') {
    // Raw function query: passed through verbatim (e.g., scroll-state(stuck: top))
    condition = state.rawCondition!;
  } else {
    // Dimension query
    condition = buildDimensionCondition(
      state.dimension || 'width',
      state.lowerBound,
      state.upperBound,
      'width',
    );
  }

  return {
    name: state.containerName,
    condition,
    negated: state.negated ?? false,
    subtype: state.subtype,
    property: state.property,
    propertyValue: state.propertyValue,
  };
}

/**
 * Convert supports condition to parsed structure
 */
function supportsToParsed(state: SupportsCondition): ParsedSupportsCondition {
  return {
    subtype: state.subtype,
    condition: state.condition,
    negated: state.negated ?? false,
  };
}

/**
 * All conditions of a variant about the element itself, as a flat array. A
 * group is one of them, as an `:is()`: see `andToCSS()`.
 */
function collectSelectorConditions(
  variant: SelectorVariant,
): ParsedSelectorCondition[] {
  return [
    ...variant.modifierConditions,
    ...variant.pseudoConditions,
    ...variant.selectorGroups.map(({ branches, negated }) => ({
      pseudo: `:is(${branches.map(branchToCSS).sort().join(', ')})`,
      negated,
    })),
  ];
}

/**
 * Convert an inner condition tree into a single SelectorVariant with
 * one SelectorGroup whose branches represent the inner OR alternatives.
 * Shared by @root(), @own(), and @parent().
 *
 * Both positive and negated cases produce one variant with one group.
 * Negation simply sets the `negated` flag, which swaps :is() for :not()
 * in the final CSS output — no De Morgan transformation is needed.
 *
 * OR branches are kept inside a single group and rendered as
 * comma-separated arguments in :is()/:not(), e.g. :root:is([a], [b]) or
 * [el]:not([a], [b]). Parent groups additionally retain their combinator.
 */
function innerConditionToVariants(
  innerCondition: ConditionNode,
  negated: boolean,
  target: 'rootGroups' | 'ownGroups' | 'parentGroups',
  direct = false,
): CSSComponents {
  const innerCSS = conditionToCSS(innerCondition);

  if (innerCSS.isImpossible || innerCSS.variants.length === 0) {
    return { variants: [], isImpossible: true };
  }

  const branches: ParsedSelectorCondition[][] = [];

  for (const innerVariant of innerCSS.variants) {
    const conditions = collectSelectorConditions(innerVariant);

    if (conditions.length > 0) {
      branches.push(conditions);
    }
  }

  if (branches.length === 0) {
    return { variants: [emptyVariant()], isImpossible: false };
  }

  const v = emptyVariant();
  if (target === 'parentGroups') {
    v.parentGroups.push({ branches, direct, negated });
  } else {
    v[target].push({ branches, negated });
  }

  return { variants: [v], isImpossible: false };
}

/**
 * Sort key for canonical condition output within selectors.
 *
 * Priority order:
 * 0: Boolean attribute selectors ([data-hovered])
 * 1: Value attribute selectors ([data-size="small"])
 * 2: Negated boolean attributes (:not([data-disabled]))
 * 3: Negated value attributes (:not([data-size="small"]))
 * 4: Pseudo-classes (:hover, :focus)
 * 5: Negated pseudo-classes (:not(:disabled))
 *
 * Secondary sort: alphabetical by attribute name / pseudo string.
 */
function conditionSortKey(cond: ParsedSelectorCondition): string {
  if ('attribute' in cond) {
    const hasValue = cond.value !== undefined ? 1 : 0;
    const neg = cond.negated ? 2 : 0;
    return `${neg + hasValue}|${cond.attribute}|${cond.value ?? ''}`;
  }
  const priority = cond.negated ? 5 : 4;
  return `${priority}|${cond.pseudo}`;
}

function sortConditions(
  conditions: ParsedSelectorCondition[],
): ParsedSelectorCondition[] {
  return conditions.toSorted((a, b) =>
    conditionSortKey(a).localeCompare(conditionSortKey(b)),
  );
}

export function branchToCSS(branch: ParsedSelectorCondition[]): string {
  let parts = '';
  for (const cond of sortConditions(branch)) {
    parts += selectorConditionToCSS(cond);
  }
  return parts;
}

/**
 * Wrap serialized selector arguments in :is() or :not().
 * Arguments are sorted for canonical output.
 */
function wrapInIsOrNot(args: string[], negated: boolean): string {
  const wrapper = negated ? ':not' : ':is';
  return `${wrapper}(${args.sort().join(', ')})`;
}

/**
 * Wrap a non-empty selector fragment in `:where(...)` to zero its
 * specificity. Tasty anchors specificity solely on the doubled class
 * (`.tXX.tXX`) and `data-element` attributes; every stateful selector
 * (modifiers, pseudos, :is()/:not() groups, root/parent context) is wrapped
 * so it contributes nothing to specificity and the cascade is decided by
 * source order alone. Empty input passes through unchanged.
 */
export function wrapWhere(inner: string): string {
  if (!inner) return '';
  return `:where(${inner})`;
}

/**
 * Convert a selector group to a CSS selector fragment.
 *
 * Single-branch groups are unwrapped (no :is() wrapper).
 * Multi-branch groups use :is() or :not().
 * Negation swaps :is() for :not().
 */
export function selectorGroupToCSS(group: SelectorGroup): string {
  if (group.branches.length === 0) return '';

  // Single branch: emit directly without :is() wrapper
  if (group.branches.length === 1) {
    const parts = branchToCSS(group.branches[0]);
    if (group.negated) {
      return `:not(${parts})`;
    }
    return parts;
  }

  return wrapInIsOrNot(group.branches.map(branchToCSS), group.negated);
}

// ============================================================================
// Modifier Subsumption (shared by optimizeGroups and dedupeSelectorConditions)
// ============================================================================

interface SubsumptionFacts {
  negatedBooleanAttrs: Set<string>;
  positiveExactValuesByAttr: Map<string, Set<string>>;
}

/**
 * Collect facts about modifier conditions for subsumption analysis.
 * Tracks negated boolean attrs (:not([attr])) and positive exact values ([attr="X"]).
 */
function collectSubsumptionFacts(
  modifiers: Iterable<ParsedModifierCondition>,
): SubsumptionFacts {
  const negatedBooleanAttrs = new Set<string>();
  const positiveExactValuesByAttr = new Map<string, Set<string>>();

  for (const mod of modifiers) {
    if (mod.negated && mod.value === undefined) {
      negatedBooleanAttrs.add(mod.attribute);
    }
    if (
      !mod.negated &&
      mod.value !== undefined &&
      (mod.operator ?? '=') === '='
    ) {
      let vals = positiveExactValuesByAttr.get(mod.attribute);
      if (!vals) {
        vals = new Set();
        positiveExactValuesByAttr.set(mod.attribute, vals);
      }
      vals.add(mod.value);
    }
  }

  return { negatedBooleanAttrs, positiveExactValuesByAttr };
}

/**
 * Check if a negated-value modifier is subsumed by stronger facts:
 * - :not([attr]) subsumes :not([attr="val"])
 * - [attr="X"] implies :not([attr="Y"]) is redundant (single exact value)
 *
 * Only applies to exact-match (=) operators; substring operators don't
 * imply exclusivity between values.
 */
function isSubsumedNegatedModifier(
  mod: ParsedModifierCondition,
  facts: SubsumptionFacts,
): boolean {
  if (!mod.negated || mod.value === undefined) return false;

  if (facts.negatedBooleanAttrs.has(mod.attribute)) return true;

  if ((mod.operator ?? '=') === '=') {
    const posVals = facts.positiveExactValuesByAttr.get(mod.attribute);
    if (posVals && posVals.size === 1 && !posVals.has(mod.value)) {
      return true;
    }
  }

  return false;
}

/**
 * Remove redundant single-condition groups that are subsumed by stronger
 * groups on the same attribute. O(n) — only inspects single-branch,
 * single-condition groups.
 */
export function optimizeGroups(groups: SelectorGroup[]): SelectorGroup[] {
  if (groups.length <= 1) return groups;

  // Exact dedup by key
  const seen = new Set<string>();
  const result: SelectorGroup[] = [];
  for (const g of groups) {
    const key = getSelectorGroupKey(g);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(g);
    }
  }

  if (result.length <= 1) return result;

  // Extract modifier conditions from simple groups for subsumption analysis
  const effectiveModifiers: ParsedModifierCondition[] = [];
  for (const g of result) {
    if (g.branches.length !== 1 || g.branches[0].length !== 1) continue;
    const cond = g.branches[0][0];
    if (!('attribute' in cond)) continue;
    // Map group-level negation onto the condition for fact collection
    effectiveModifiers.push({
      ...cond,
      negated: g.negated !== cond.negated,
    });
  }

  const facts = collectSubsumptionFacts(effectiveModifiers);
  if (
    facts.negatedBooleanAttrs.size === 0 &&
    facts.positiveExactValuesByAttr.size === 0
  ) {
    return result;
  }

  return result.filter((g) => {
    if (g.branches.length !== 1 || g.branches[0].length !== 1) return true;
    const cond = g.branches[0][0];
    if (
      !('attribute' in cond) ||
      !g.negated ||
      cond.negated ||
      cond.value === undefined
    ) {
      return true;
    }
    return !isSubsumedNegatedModifier({ ...cond, negated: true }, facts);
  });
}

/**
 * Convert root groups to the state segment they put on the root element
 * (e.g. `[data-schema="dark"]`), without the `:root` anchor. Used where the
 * styled selector is the root itself, so the states join it instead of
 * becoming its ancestor.
 */
export function rootGroupsToStateCSS(
  groups: SelectorGroup[],
): string | undefined {
  if (groups.length === 0) return undefined;

  const optimized = optimizeGroups(groups);
  if (optimized.length === 0) return undefined;

  let state = '';
  for (const group of optimized) {
    state += selectorGroupToCSS(group);
  }
  return state;
}

/**
 * Convert a root-state segment to the ancestor prefix placed before the
 * styled selector (for final output).
 */
export function rootStateToPrefix(state: string): string {
  // The root context prefix carries zero specificity: wrap the whole
  // `:root...` selector in :where() so neither the :root pseudo nor its
  // state groups contribute to specificity.
  return wrapWhere(`:root${state}`);
}

/**
 * Convert parent groups to CSS selector fragments (for final output).
 * Each group produces its own :is()/:not() wrapper with a combinator
 * suffix (` *` or ` > *`) appended to each branch.
 */
export function parentGroupsToCSS(groups: ParentGroup[]): string {
  let result = '';
  for (const group of groups) {
    const combinator = group.direct ? ' > *' : ' *';
    const args = group.branches.map(
      (branch) => branchToCSS(branch) + combinator,
    );
    // Ancestor context selectors carry zero specificity: wrap in :where().
    // Negation goes inside as :where(:not(...)) so the negated ancestor
    // adds nothing either.
    const inner = group.negated
      ? `:not(${args.sort().join(', ')})`
      : args.sort().join(', ');
    result += wrapWhere(inner);
  }
  return result;
}

/**
 * Convert a modifier or pseudo condition to a CSS selector fragment
 */
function selectorConditionToCSS(cond: ParsedSelectorCondition): string {
  if ('attribute' in cond) {
    return modifierToCSS(cond);
  }
  return pseudoToCSS(cond);
}

/** The key of the test itself, whether it is negated or not. */
function getAttributeTestKey(mod: ParsedModifierCondition): string {
  return mod.value === undefined
    ? mod.attribute
    : `${mod.attribute}${mod.operator || '='}${mod.value}`;
}

/**
 * Get unique key for a modifier condition
 */
function getModifierKey(mod: ParsedModifierCondition): string {
  const base = getAttributeTestKey(mod);
  return mod.negated ? `!${base}` : base;
}

/**
 * Get unique key for a pseudo condition
 */
function getPseudoKey(pseudo: ParsedPseudoCondition): string {
  return pseudo.negated ? `!${pseudo.pseudo}` : pseudo.pseudo;
}

/**
 * Get unique key for any selector condition (modifier or pseudo)
 */
function getSelectorConditionKey(cond: ParsedSelectorCondition): string {
  return 'attribute' in cond
    ? `mod:${getModifierKey(cond)}`
    : `pseudo:${getPseudoKey(cond)}`;
}

/**
 * Deduplicate selector conditions (modifiers or pseudos).
 * Shared by root, parent, and own conditions.
 */
function dedupeSelectorConditions(
  conditions: ParsedSelectorCondition[],
): ParsedSelectorCondition[] {
  // Pass 1: exact-key dedup
  const seen = new Set<string>();
  const result: ParsedSelectorCondition[] = [];
  for (const c of conditions) {
    const key = getSelectorConditionKey(c);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(c);
    }
  }

  // Pass 2: remove negated value modifiers subsumed by other modifiers
  const modifiers = result.filter(
    (c): c is ParsedModifierCondition => 'attribute' in c,
  );
  const facts = collectSubsumptionFacts(modifiers);
  if (
    facts.negatedBooleanAttrs.size === 0 &&
    facts.positiveExactValuesByAttr.size === 0
  ) {
    return result;
  }

  return result.filter((c) => {
    if (!('attribute' in c)) return true;
    if (isSubsumedNegatedModifier(c, facts)) return false;
    // [data-attr] is redundant when [data-attr="val"] already present
    if (
      !c.negated &&
      c.value === undefined &&
      facts.positiveExactValuesByAttr.has(c.attribute)
    ) {
      return false;
    }
    return true;
  });
}

/**
 * Check for selector condition contradiction (modifier or pseudo with opposite negation).
 * Shared by root, parent, and own conditions.
 */
function hasSelectorConditionContradiction(
  conditions: ParsedSelectorCondition[],
): boolean {
  const byKey = new Map<string, boolean>();

  for (const condition of conditions) {
    const key =
      'attribute' in condition
        ? `mod:${getAttributeTestKey(condition)}`
        : `pseudo:${condition.pseudo}`;
    const existing = byKey.get(key);
    if (existing !== undefined && existing !== !condition.negated) {
      return true;
    }
    byKey.set(key, !condition.negated);
  }

  return false;
}

/**
 * Check for parent group contradiction: same target (direct + conditions)
 * with opposite negation. E.g. :not([data-hovered] *) and :is([data-hovered] *)
 * in the same variant is impossible.
 */
function getBranchesKey(branches: ParsedSelectorCondition[][]): string {
  if (branches.length === 1) {
    const b = branches[0];
    if (b.length === 1) return getSelectorConditionKey(b[0]);
    return b.map(getSelectorConditionKey).sort().join('+');
  }
  return branches
    .map((b) => b.map(getSelectorConditionKey).sort().join('+'))
    .sort()
    .join(',');
}

function hasParentGroupContradiction(groups: ParentGroup[]): boolean {
  const byBaseKey = new Map<string, boolean>();

  for (const g of groups) {
    const baseKey = `${g.direct ? '>' : ''}(${getBranchesKey(g.branches)})`;
    const existing = byBaseKey.get(baseKey);
    if (existing !== undefined && existing !== !g.negated) {
      return true;
    }
    byBaseKey.set(baseKey, !g.negated);
  }
  return false;
}

/**
 * Check for selector group contradiction: same branches with opposite negation.
 * E.g. :is([data-a]) and :not([data-a]) in the same variant is impossible.
 */
function hasSelectorGroupContradiction(groups: SelectorGroup[]): boolean {
  const byBaseKey = new Map<string, boolean>();

  for (const g of groups) {
    const baseKey = getBranchesKey(g.branches);
    const existing = byBaseKey.get(baseKey);
    if (existing !== undefined && existing !== !g.negated) {
      return true;
    }
    byBaseKey.set(baseKey, !g.negated);
  }
  return false;
}

/**
 * Merge two selector variants (AND operation)
 * Deduplicates conditions and checks for contradictions
 */
function mergeVariants(
  a: SelectorVariant,
  b: SelectorVariant,
): SelectorVariant | null {
  // Merge media conditions and check for contradictions
  const mergedMedia = dedupeMediaConditions([
    ...a.mediaConditions,
    ...b.mediaConditions,
  ]);
  if (hasMediaContradiction(mergedMedia)) {
    return null; // Impossible variant
  }

  // Concatenate root groups, optimize, and check for contradictions
  const mergedRootGroups = optimizeGroups([...a.rootGroups, ...b.rootGroups]);
  if (hasSelectorGroupContradiction(mergedRootGroups)) {
    return null; // Impossible variant
  }

  // Merge modifier and pseudo conditions separately, then cross-check
  const mergedModifiers = dedupeSelectorConditions([
    ...a.modifierConditions,
    ...b.modifierConditions,
  ]) as ParsedModifierCondition[];
  const mergedPseudos = dedupeSelectorConditions([
    ...a.pseudoConditions,
    ...b.pseudoConditions,
  ]) as ParsedPseudoCondition[];
  if (
    hasSelectorConditionContradiction([...mergedModifiers, ...mergedPseudos])
  ) {
    return null; // Impossible variant
  }

  // Concatenate selector groups, optimize, and check for contradictions
  const mergedSelectorGroups = optimizeGroups([
    ...a.selectorGroups,
    ...b.selectorGroups,
  ]);
  if (hasSelectorGroupContradiction(mergedSelectorGroups)) {
    return null; // Impossible variant
  }

  // Concatenate parent groups (each group is an independent :is() wrapper)
  const mergedParentGroups = [...a.parentGroups, ...b.parentGroups];
  if (hasParentGroupContradiction(mergedParentGroups)) {
    return null; // Impossible variant
  }

  // Concatenate own groups, optimize, and check for contradictions
  const mergedOwnGroups = optimizeGroups([...a.ownGroups, ...b.ownGroups]);
  if (hasSelectorGroupContradiction(mergedOwnGroups)) {
    return null; // Impossible variant
  }

  // Merge container conditions and check for contradictions
  const mergedContainers = dedupeContainerConditions([
    ...a.containerConditions,
    ...b.containerConditions,
  ]);
  if (hasContainerStyleContradiction(mergedContainers)) {
    return null; // Impossible variant
  }

  // Merge supports conditions and check for contradictions
  const mergedSupports = dedupeSupportsConditions([
    ...a.supportsConditions,
    ...b.supportsConditions,
  ]);
  if (hasSupportsContradiction(mergedSupports)) {
    return null; // Impossible variant
  }

  const startingStyle = a.startingStyle ?? b.startingStyle;
  if (startingStyle !== (b.startingStyle ?? startingStyle)) {
    return null; // Impossible variant
  }

  return {
    modifierConditions: mergedModifiers,
    pseudoConditions: mergedPseudos,
    selectorGroups: mergedSelectorGroups,
    ownGroups: mergedOwnGroups,
    mediaConditions: mergedMedia,
    containerConditions: mergedContainers,
    supportsConditions: mergedSupports,
    rootGroups: mergedRootGroups,
    parentGroups: mergedParentGroups,
    startingStyle,
  };
}

// Contradiction-detection helpers (`hasMediaContradiction`,
// `hasContainerStyleContradiction`, `hasSupportsContradiction`) and the
// matching `dedupe*Conditions` helpers live in `./materialize-contradictions`.
// They're imported at the top of this file.

const variantKeyCache = new WeakMap<SelectorVariant, string>();

/**
 * Get a unique key for a variant (for deduplication).
 * Cached via WeakMap since variants are compared multiple times during
 * deduplication and sorting.
 */
function getSelectorGroupKey(g: SelectorGroup): string {
  return `${g.negated ? '!' : ''}(${getBranchesKey(g.branches)})`;
}

/**
 * Get a context key for a variant — everything except flat modifier/pseudo
 * conditions. Variants with the same context key can be merged into an
 * :is() group. Also used by getVariantKey as the shared non-selector portion.
 */
function getVariantContextKey(v: SelectorVariant): string {
  const mediaKey = v.mediaConditions
    .map((c) => `${c.subtype}:${c.negated ? '!' : ''}${c.condition}`)
    .sort()
    .join('|');
  const containerKey = v.containerConditions
    .map((c) => `${c.name ?? ''}:${c.negated ? '!' : ''}${c.condition}`)
    .sort()
    .join('|');
  const supportsKey = v.supportsConditions
    .map((c) => `${c.subtype}:${c.negated ? '!' : ''}${c.condition}`)
    .sort()
    .join('|');
  const rootKey = v.rootGroups.map(getSelectorGroupKey).sort().join('|');
  const parentKey = v.parentGroups.map(getParentGroupKey).sort().join('|');
  const ownKey = v.ownGroups.map(getSelectorGroupKey).sort().join('|');
  const selectorGroupKey = v.selectorGroups
    .map(getSelectorGroupKey)
    .sort()
    .join('|');

  return [
    mediaKey,
    containerKey,
    supportsKey,
    rootKey,
    parentKey,
    ownKey,
    selectorGroupKey,
    v.startingStyle,
  ].join('###');
}

function getVariantKey(v: SelectorVariant): string {
  const cached = variantKeyCache.get(v);
  if (cached !== undefined) return cached;
  const modifierKey = v.modifierConditions.map(getModifierKey).sort().join('|');
  const pseudoKey = v.pseudoConditions.map(getPseudoKey).sort().join('|');
  const key = modifierKey + '###' + pseudoKey + '###' + getVariantContextKey(v);
  variantKeyCache.set(v, key);
  return key;
}

/**
 * Total number of leaf conditions in a variant (for superset / dedup comparisons).
 */
function groupConditionCount(
  groups: readonly { branches: ParsedSelectorCondition[][] }[],
): number {
  return groups.reduce(
    (sum, g) => sum + g.branches.reduce((s, b) => s + b.length, 0),
    0,
  );
}

function variantConditionCount(v: SelectorVariant): number {
  return (
    v.modifierConditions.length +
    v.pseudoConditions.length +
    groupConditionCount(v.selectorGroups) +
    groupConditionCount(v.ownGroups) +
    v.mediaConditions.length +
    v.containerConditions.length +
    v.supportsConditions.length +
    groupConditionCount(v.rootGroups) +
    groupConditionCount(v.parentGroups)
  );
}

/**
 * Check if variant A is a superset of variant B (A is more restrictive)
 *
 * If A has all of B's conditions plus more, then A is redundant
 * because B already covers the same cases (and more).
 *
 * Example:
 *   A: :not([size=large]):not([size=medium]):not([size=small])
 *   B: :not([size=large])
 *   A is a superset of B, so A is redundant when B exists.
 */
function isVariantSuperset(a: SelectorVariant, b: SelectorVariant): boolean {
  // Must have same context
  if (a.startingStyle !== b.startingStyle) return false;

  // Check if a.rootGroups is superset of b.rootGroups
  if (!isSelectorGroupsSuperset(a.rootGroups, b.rootGroups)) return false;

  // Check if a.mediaConditions is superset of b.mediaConditions
  if (!isMediaConditionsSuperset(a.mediaConditions, b.mediaConditions))
    return false;

  // Check if a.containerConditions is superset of b.containerConditions
  if (
    !isContainerConditionsSuperset(a.containerConditions, b.containerConditions)
  )
    return false;

  // Check if a.supportsConditions is superset of b.supportsConditions
  if (!isSupportsConditionsSuperset(a.supportsConditions, b.supportsConditions))
    return false;

  // Check if a.modifierConditions is superset of b.modifierConditions
  if (!isModifierConditionsSuperset(a.modifierConditions, b.modifierConditions))
    return false;

  // Check if a.pseudoConditions is superset of b.pseudoConditions
  if (!isPseudoConditionsSuperset(a.pseudoConditions, b.pseudoConditions))
    return false;

  // Check if a.selectorGroups is superset of b.selectorGroups
  if (!isSelectorGroupsSuperset(a.selectorGroups, b.selectorGroups))
    return false;

  // Check if a.ownGroups is superset of b.ownGroups
  if (!isSelectorGroupsSuperset(a.ownGroups, b.ownGroups)) return false;

  // Check if a.parentGroups is superset of b.parentGroups
  if (!isParentGroupsSuperset(a.parentGroups, b.parentGroups)) return false;

  return variantConditionCount(a) > variantConditionCount(b);
}

/**
 * Generic superset check: true if every item in B has a matching key in A.
 */
function isConditionsSuperset<T>(
  a: T[],
  b: T[],
  getKey: (item: T) => string,
): boolean {
  const aKeys = new Set(a.map(getKey));
  return b.every((c) => aKeys.has(getKey(c)));
}

function isMediaConditionsSuperset(
  a: ParsedMediaCondition[],
  b: ParsedMediaCondition[],
): boolean {
  return isConditionsSuperset(
    a,
    b,
    (c) => `${c.subtype}|${c.condition}|${c.negated}`,
  );
}

function isContainerConditionsSuperset(
  a: ParsedContainerCondition[],
  b: ParsedContainerCondition[],
): boolean {
  return isConditionsSuperset(
    a,
    b,
    (c) => `${c.name ?? ''}|${c.condition}|${c.negated}`,
  );
}

function isSupportsConditionsSuperset(
  a: ParsedSupportsCondition[],
  b: ParsedSupportsCondition[],
): boolean {
  return isConditionsSuperset(
    a,
    b,
    (c) => `${c.subtype}|${c.condition}|${c.negated}`,
  );
}

function isModifierConditionsSuperset(
  a: ParsedModifierCondition[],
  b: ParsedModifierCondition[],
): boolean {
  return isConditionsSuperset(a, b, getModifierKey);
}

function isPseudoConditionsSuperset(
  a: ParsedPseudoCondition[],
  b: ParsedPseudoCondition[],
): boolean {
  return isConditionsSuperset(a, b, getPseudoKey);
}

function isSelectorGroupsSuperset(
  a: SelectorGroup[],
  b: SelectorGroup[],
): boolean {
  if (a.length < b.length) return false;
  return isConditionsSuperset(a, b, getSelectorGroupKey);
}

/**
 * Check if parent groups A is a superset of B.
 * Each group in B must have a matching group in A.
 */
function isParentGroupsSuperset(a: ParentGroup[], b: ParentGroup[]): boolean {
  if (a.length < b.length) return false;
  return isConditionsSuperset(a, b, getParentGroupKey);
}

function getParentGroupKey(g: ParentGroup): string {
  return `${g.negated ? '!' : ''}${g.direct ? '>' : ''}(${getBranchesKey(g.branches)})`;
}

/**
 * Deduplicate variants
 *
 * Removes:
 * 1. Exact duplicates (same key)
 * 2. Superset variants (more restrictive selectors that are redundant)
 */
function dedupeVariants(variants: SelectorVariant[]): SelectorVariant[] {
  if (variants.length <= 1) return variants;

  // First pass: exact deduplication
  const seen = new Set<string>();
  const result: SelectorVariant[] = [];

  for (const v of variants) {
    const key = getVariantKey(v);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(v);
    }
  }

  if (result.length <= 1) return result;

  // Second pass: remove supersets (more restrictive variants)
  // Sort by total condition count (fewer conditions = less restrictive = keep)
  result.sort((a, b) => variantConditionCount(a) - variantConditionCount(b));

  // Remove variants that are supersets of earlier (less restrictive) variants
  const filtered: SelectorVariant[] = [];
  for (const candidate of result) {
    let isRedundant = false;
    for (const kept of filtered) {
      if (isVariantSuperset(candidate, kept)) {
        isRedundant = true;
        break;
      }
    }
    if (!isRedundant) {
      filtered.push(candidate);
    }
  }

  return filtered;
}

/**
 * How many variants an AND may expand to before its remaining ORs are kept as
 * `:is()` groups. Below it, multiplying gives the shorter CSS: it drops the
 * combinations that contradict each other.
 */
const MAX_EXPANDED_VARIANTS = 8;

/**
 * Combine AND conditions into CSS
 *
 * AND of conditions means cartesian product of variants:
 * (A1 | A2) & (B1 | B2) = A1&B1 | A1&B2 | A2&B1 | A2&B2
 *
 * Variants that result in contradictions (e.g., conflicting media rules)
 * are filtered out.
 *
 * ORs that test different states multiply without contradictions, so each one
 * would multiply the size of the selector. Past `MAX_EXPANDED_VARIANTS`, an OR
 * joins as `:is(B1, B2)` instead, and the sizes add up. Only alternatives in
 * the same context (at-rules, root, parent, own) fit in one `:is()`.
 */
function andToCSS(children: ConditionNode[]): CSSComponents {
  // Make inner OR branches exclusive before materializing so the
  // Cartesian product produces non-overlapping CSS variants. Then merge the
  // range terms, negations included, so `not (w >= 640px)` and `w >= 480px`
  // become one `480px <= w < 640px`.
  const exclusiveChildren = mergeRanges(
    makeOrBranchesExclusive(children),
    true,
  );

  // Start with a single empty variant
  let currentVariants: SelectorVariant[] = [emptyVariant()];

  for (const child of exclusiveChildren) {
    const { variants } = conditionToCSSInner(child);
    let product = multiplyVariants(currentVariants, variants);

    if (product.length > MAX_EXPANDED_VARIANTS) {
      const grouped = mergeVariantsIntoSelectorGroups(variants);
      if (grouped.length < variants.length) {
        product = multiplyVariants(currentVariants, grouped);
      }
    }

    if (product.length === 0) {
      return { variants: [], isImpossible: true };
    }

    currentVariants = product;
  }

  return {
    variants: currentVariants,
    isImpossible: false,
  };
}

/**
 * Every combination of a left and a right variant, without the impossible and
 * the redundant ones.
 */
function multiplyVariants(
  left: SelectorVariant[],
  right: SelectorVariant[],
): SelectorVariant[] {
  const product: SelectorVariant[] = [];

  for (const a of left) {
    for (const b of right) {
      const merged = mergeVariants(a, b);
      if (merged !== null) product.push(merged);
    }
  }

  return dedupeVariants(product);
}

/**
 * Check if a condition involves an `@supports` query (recursively).
 */
function branchHasSupports(node: ConditionNode): boolean {
  if (node.kind === 'state') {
    return node.type === 'supports';
  }
  if (isCompoundCondition(node)) {
    return node.children.some(branchHasSupports);
  }
  return false;
}

/**
 * Make OR branches within AND children mutually exclusive.
 *
 * For an AND child that is OR(A, B), transforms it to OR(A, B & !A)
 * so that when andToCSS does a Cartesian product, the resulting
 * CSS variants don't overlap.
 *
 * Only transforms OR children whose branches actually produce
 * different at-rule contexts when materialized. This avoids
 * breaking cases where contradiction detection in the Cartesian
 * product naturally handles deduplication.
 */
function makeOrBranchesExclusive(children: ConditionNode[]): ConditionNode[] {
  return children.map((child) => {
    if (!isCompoundCondition(child) || child.operator !== 'OR') return child;
    if (child.children.length <= 1) return child;

    // Only apply when branches produce different at-rule contexts.
    // Materialize each branch and compare context keys. If all branches
    // produce the same context key, the :is() merging handles it.
    if (!branchesProduceDifferentContexts(child.children)) return child;

    // Process `@supports` branches first so a negated feature guard becomes
    // the bare "feature unsupported" fallback and every dependent negation
    // (e.g. a `@container scroll-state(...)` query) nests inside the
    // supported scope. Without this, `simplify`'s alphabetical ordering can
    // emit a dependent query negation bare, where it is meaningless when the
    // feature is unsupported. Stable for ties.
    const sortedBranches = [...child.children].sort(
      (a, b) => (branchHasSupports(a) ? 0 : 1) - (branchHasSupports(b) ? 0 : 1),
    );

    const exclusiveBranches: ConditionNode[] = [];
    const priorBranches: ConditionNode[] = [];

    for (const branch of sortedBranches) {
      if (priorBranches.length === 0) {
        exclusiveBranches.push(branch);
      } else {
        let exclusive: ConditionNode = branch;
        for (const prior of priorBranches) {
          exclusive = and(exclusive, not(prior));
        }
        const simplified = simplifyCondition(exclusive);
        if (simplified.kind !== 'false') {
          exclusiveBranches.push(simplified);
        }
      }
      priorBranches.push(branch);
    }

    if (exclusiveBranches.length === 0) {
      return child;
    }
    if (exclusiveBranches.length === 1) {
      return exclusiveBranches[0];
    }

    return {
      kind: 'compound' as const,
      operator: 'OR' as const,
      children: exclusiveBranches,
    };
  });
}

/**
 * Check if OR branches produce different at-rule contexts when
 * materialized. If so, the Cartesian product in andToCSS will
 * create overlapping CSS variants that need exclusive expansion.
 *
 * Exported so Stage 2a (`expandOrConditions` in `exclusive.ts`) can
 * reuse the same heuristic and skip OR expansion when every branch
 * lives in the same at-rule/root/parent/own context — pure-selector
 * ORs are better collapsed into `:is(...)` at materialization time
 * than expanded into mutually-exclusive `A | (B & !A) | …` cascades.
 */
export function branchesProduceDifferentContexts(
  branches: ConditionNode[],
): boolean {
  const contextKeys = new Set<string>();

  for (const branch of branches) {
    const css = conditionToCSS(branch);
    if (css.isImpossible) continue;

    for (const v of css.variants) {
      contextKeys.add(getVariantContextKey(v));
    }
  }

  return contextKeys.size > 1;
}

/**
 * Serialize a single negated own-element selector leaf (modifier or pseudo)
 * to its *positive* selector string, for use inside a combined `:not(...)`.
 *
 * Returns `null` when the node is not a negated, own-element selector leaf
 * (e.g. positive, or a media/container/parent/root/own/supports/starting
 * wrapper, or a compound), which means it cannot participate in De Morgan
 * recombination.
 */
function negatedSelectorLeafToPositiveSelector(
  node: ConditionNode,
): string | null {
  if (node.kind !== 'state' || !node.negated) return null;

  if (node.type === 'modifier') {
    return modifierToCSS({
      attribute: node.attribute,
      value: node.value,
      operator: node.operator,
      negated: false,
    });
  }

  if (node.type === 'pseudo') {
    // `pseudo` may itself be a `:is(X)`/`:where(X)` wrapper (from a parsed
    // `:not(X)`); unwrap so the recombined `:not(...)` stays compound-safe.
    const p = node.pseudo;
    if ((p.startsWith(':is(') || p.startsWith(':where(')) && !p.includes(',')) {
      const inner = p.slice(p.indexOf('(') + 1, -1);
      if (!/\s/.test(inner)) return inner;
      return `:is(${inner})`;
    }
    return p;
  }

  return null;
}

/**
 * De Morgan recombination for an OR whose every branch is a negated
 * own-element selector leaf:
 *
 *   OR(¬a, ¬b, ¬c)  ≡  ¬(a ∧ b ∧ c)  →  single `:not(a b c)`
 *
 * This keeps the catch-all/default exclusive condition (which has no
 * positive terms to prune against) from exploding into a Cartesian product
 * of OR branches at `andToCSS`. Returns `null` when recombination does not
 * apply, so genuine unions (e.g. `:hover | :focus`) fall through to the
 * normal per-branch materialization.
 */
function tryRecombineNegatedSelectorOr(
  children: ConditionNode[],
): CSSComponents | null {
  if (children.length < 2) return null;

  const positiveSelectors: string[] = [];
  for (const child of children) {
    const sel = negatedSelectorLeafToPositiveSelector(child);
    if (sel === null) return null;
    positiveSelectors.push(sel);
  }

  // Stable ordering for deterministic hashing/dedupe.
  positiveSelectors.sort();
  const compound = positiveSelectors.join('');

  const v = emptyVariant();
  v.pseudoConditions.push({ pseudo: `:is(${compound})`, negated: true });
  return { variants: [v], isImpossible: false };
}

/**
 * Combine OR conditions into CSS
 *
 * OR in CSS means multiple selector variants (DNF).
 * After deduplication, variants that differ only in their base
 * modifier/pseudo conditions are merged into :is() groups.
 *
 * Note: OR exclusivity is handled at the pipeline level (expandOrConditions),
 * so here we just collect all variants. Any remaining ORs in the condition
 * tree (e.g., from De Morgan expansion) are handled as simple alternatives.
 */
function orToCSS(children: ConditionNode[]): CSSComponents {
  // De Morgan recombination: OR(¬a, ¬b, ...) → single :not(a b ...).
  const recombined = tryRecombineNegatedSelectorOr(children);
  if (recombined !== null) {
    return recombined;
  }

  const allVariants: SelectorVariant[] = [];

  for (const child of children) {
    const childCSS = conditionToCSSInner(child);
    if (childCSS.isImpossible) continue;

    allVariants.push(...childCSS.variants);
  }

  if (allVariants.length === 0) {
    return { variants: [], isImpossible: true };
  }

  return {
    variants: dedupeVariants(allVariants),
    isImpossible: false,
  };
}

// ============================================================================
// OR → :is() Merging
// ============================================================================

/**
 * Find keys present in ALL condition arrays.
 */
function findCommonKeys<T>(
  conditionSets: T[][],
  getKey: (item: T) => string,
): Set<string> {
  if (conditionSets.length === 0) return new Set();

  const common = new Set(conditionSets[0].map(getKey));
  for (let i = 1; i < conditionSets.length; i++) {
    const keys = new Set(conditionSets[i].map(getKey));
    for (const key of common) {
      if (!keys.has(key)) common.delete(key);
    }
  }
  return common;
}

/**
 * Merge OR variants that share the same "context" (at-rules, root, parent,
 * own, starting) into a single variant with a SelectorGroup.
 *
 * Variants with no modifier/pseudo conditions are kept separate (they match
 * unconditionally and can't be expressed inside :is()).
 */
export function mergeVariantsIntoSelectorGroups(
  variants: SelectorVariant[],
): SelectorVariant[] {
  if (variants.length <= 1) return variants;

  // Group variants by their context (everything except flat modifier/pseudo)
  const groups = new Map<string, SelectorVariant[]>();
  for (const v of variants) {
    const key = getVariantContextKey(v);
    const group = groups.get(key);
    if (group) group.push(v);
    else groups.set(key, [v]);
  }

  const result: SelectorVariant[] = [];
  for (const group of groups.values()) {
    if (group.length === 1) {
      result.push(group[0]);
      continue;
    }

    // Separate variants with no selector conditions (can't merge into :is())
    const withSelectors: SelectorVariant[] = [];
    const withoutSelectors: SelectorVariant[] = [];
    for (const v of group) {
      if (
        v.modifierConditions.length === 0 &&
        v.pseudoConditions.length === 0
      ) {
        withoutSelectors.push(v);
      } else {
        withSelectors.push(v);
      }
    }

    result.push(...withoutSelectors);

    if (withSelectors.length <= 1) {
      result.push(...withSelectors);
      continue;
    }

    // Factor out common conditions and create a SelectorGroup
    result.push(factorAndGroup(withSelectors));
  }

  return result;
}

/**
 * Factor common modifier/pseudo conditions out of variants and create
 * a single variant with a SelectorGroup for the remaining (differing)
 * conditions.
 *
 * The variants must share one context key (identical at-rules,
 * root/parent/own/selector groups, startingStyle), by which the caller groups
 * them.
 */
function factorAndGroup(variants: SelectorVariant[]): SelectorVariant {
  // Find common modifier and pseudo keys across ALL variants
  const commonModKeys = findCommonKeys(
    variants.map((v) => v.modifierConditions),
    getModifierKey,
  );
  const commonPseudoKeys = findCommonKeys(
    variants.map((v) => v.pseudoConditions),
    getPseudoKey,
  );

  // Extract common conditions from first variant
  const commonModifiers = variants[0].modifierConditions.filter((m) =>
    commonModKeys.has(getModifierKey(m)),
  );
  const commonPseudos = variants[0].pseudoConditions.filter((p) =>
    commonPseudoKeys.has(getPseudoKey(p)),
  );

  // Build branches from remaining (non-common) conditions.
  // If any variant has only common conditions (empty branch), it matches
  // unconditionally within this context — the :is() group would lose it.
  // In that case, return the broadest variant (common conditions only).
  const branches: ParsedSelectorCondition[][] = [];
  let hasEmptyBranch = false;
  for (const v of variants) {
    const branch: ParsedSelectorCondition[] = [];
    for (const mod of v.modifierConditions) {
      if (!commonModKeys.has(getModifierKey(mod))) branch.push(mod);
    }
    for (const pseudo of v.pseudoConditions) {
      if (!commonPseudoKeys.has(getPseudoKey(pseudo))) branch.push(pseudo);
    }
    if (branch.length > 0) {
      branches.push(branch);
    } else {
      hasEmptyBranch = true;
    }
  }

  // If a variant has only common conditions, it's the broadest match —
  // the :is() group with specific branches is subsumed by it.
  // Return the variant with common conditions only.
  if (hasEmptyBranch) {
    return {
      ...variants[0],
      modifierConditions: commonModifiers,
      pseudoConditions: commonPseudos,
    };
  }

  // Try to factor branches into independent :is() groups per attribute
  // e.g. 4 branches for 2 attrs × 2 values → two :is() groups of 2
  const factoredGroups = tryFactorIntoDimensions(branches);
  if (factoredGroups) {
    return {
      modifierConditions: commonModifiers,
      pseudoConditions: commonPseudos,
      selectorGroups: [...variants[0].selectorGroups, ...factoredGroups],
      ownGroups: [...variants[0].ownGroups],
      mediaConditions: [...variants[0].mediaConditions],
      containerConditions: [...variants[0].containerConditions],
      supportsConditions: [...variants[0].supportsConditions],
      rootGroups: [...variants[0].rootGroups],
      parentGroups: [...variants[0].parentGroups],
      startingStyle: variants[0].startingStyle,
    };
  }

  return {
    modifierConditions: commonModifiers,
    pseudoConditions: commonPseudos,
    selectorGroups: [
      ...variants[0].selectorGroups,
      { branches, negated: false },
    ],
    ownGroups: [...variants[0].ownGroups],
    mediaConditions: [...variants[0].mediaConditions],
    containerConditions: [...variants[0].containerConditions],
    supportsConditions: [...variants[0].supportsConditions],
    rootGroups: [...variants[0].rootGroups],
    parentGroups: [...variants[0].parentGroups],
    startingStyle: variants[0].startingStyle,
  };
}

/**
 * Detect when branches form a complete Cartesian product of independent
 * modifier attribute dimensions and return one SelectorGroup per dimension.
 *
 * Example: 4 branches for 2 attributes × 2 values each →
 *   :is(A1, A2):is(B1, B2)  instead of  :is(A1B1, A1B2, A2B1, A2B2)
 */
function tryFactorIntoDimensions(
  branches: ParsedSelectorCondition[][],
): SelectorGroup[] | null {
  if (branches.length < 4) return null;

  // Only factor modifier-only branches
  const dimensions = new Map<string, Map<string, ParsedModifierCondition>>();
  for (const branch of branches) {
    for (const cond of branch) {
      if (!('attribute' in cond)) return null;
      if (!dimensions.has(cond.attribute)) {
        dimensions.set(cond.attribute, new Map());
      }
      dimensions.get(cond.attribute)!.set(getModifierKey(cond), cond);
    }
  }

  if (dimensions.size < 2) return null;

  // Each branch must have exactly one condition per dimension
  for (const branch of branches) {
    const seen = new Set<string>();
    for (const cond of branch) {
      const attr = (cond as ParsedModifierCondition).attribute;
      if (seen.has(attr)) return null;
      seen.add(attr);
    }
    if (seen.size !== dimensions.size) return null;
  }

  // Branch count must equal product of dimension sizes (complete product)
  let expectedCount = 1;
  for (const vals of dimensions.values()) {
    expectedCount *= vals.size;
  }
  if (branches.length !== expectedCount) return null;

  return [...dimensions.values()].map((vals) => ({
    branches: [...vals.values()].map((cond) => [
      cond as ParsedSelectorCondition,
    ]),
    negated: false,
  }));
}

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * A band gets its two bounds apart. Next.js with webpack writes one as
 * `(min-width: …) and (max-width: …)`, which is not valid right after a `not`,
 * so a browser would drop the rule.
 */
function negateMediaFeature(condition: ParsedMediaCondition): string {
  const { dimension, lowerBound, upperBound } = condition;
  const css =
    lowerBound && upperBound
      ? `(${buildDimensionCondition(dimension!, lowerBound)} and ${buildDimensionCondition(dimension!, undefined, upperBound)})`
      : condition.condition;
  return `(not ${css})`;
}

/**
 * Build at-rules array from a variant
 */
export function buildAtRulesFromVariant(variant: SelectorVariant): string[] {
  const atRules: string[] = [];

  // A media type has to come first in its query, and a `not` before it negates
  // the whole query. So each type has an at-rule of its own, around the rest.
  const mediaFeatures: string[] = [];
  for (const c of variant.mediaConditions) {
    if (c.subtype === 'type') {
      atRules.push(`@media ${c.negated ? 'not ' : ''}${c.condition}`);
    } else {
      mediaFeatures.push(c.negated ? negateMediaFeature(c) : c.condition);
    }
  }
  if (mediaFeatures.length > 0) {
    atRules.push(`@media ${mediaFeatures.sort().join(' and ')}`);
  }

  // Add container rules - group by container name and combine with "and"
  if (variant.containerConditions.length > 0) {
    // Group conditions by container name (undefined = unnamed/nearest)
    const byName = new Map<string | undefined, ParsedContainerCondition[]>();
    for (const cond of variant.containerConditions) {
      const group = byName.get(cond.name) || [];
      group.push(cond);
      byName.set(cond.name, group);
    }

    // Build one @container rule per container name
    for (const [name, conditions] of byName) {
      // CSS Container Query syntax requires parentheses around negated conditions:
      // @container (not style(--x)) and style(--y) - NOT @container not style(--x) and style(--y)
      const conditionParts = conditions.map((c) =>
        c.negated ? `(not ${c.condition})` : c.condition,
      );
      const namePrefix = name ? `${name} ` : '';
      atRules.push(`@container ${namePrefix}${conditionParts.join(' and ')}`);
    }
  }

  // Add supports rules - combine all conditions with "and"
  if (variant.supportsConditions.length > 0) {
    const conditionParts = variant.supportsConditions.map((c) => {
      // Build the condition based on subtype
      // feature: (display: grid) or (not (display: grid))
      // selector: selector(:has(*)) or (not selector(:has(*)))
      if (c.subtype === 'selector') {
        const selectorCond = `selector(${c.condition})`;
        return c.negated ? `(not ${selectorCond})` : selectorCond;
      } else {
        const featureCond = `(${c.condition})`;
        return c.negated ? `(not ${featureCond})` : featureCond;
      }
    });
    atRules.push(`@supports ${conditionParts.join(' and ')}`);
  }

  return atRules;
}

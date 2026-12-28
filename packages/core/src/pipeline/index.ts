/**
 * Tasty Style Rendering Pipeline
 *
 * Main entrypoint for the style rendering pipeline. Transforms a `Styles`
 * object into an array of `CSSRule` objects ready for DOM injection.
 *
 * Per-handler stages (see packages/tastyle/docs/pipeline.md for full detail):
 *   0.  PRE-PARSE NORMALIZATION    - extractCompoundStates (exclusive.ts)
 *   1.  PARSE CONDITIONS           - parseStyleEntries + parseStateKey
 *   1b. MERGE ENTRIES BY VALUE     - mergeEntriesByValue (exclusive.ts)
 *   2a. EXPAND USER OR BRANCHES    - expandOrConditions (exclusive.ts)
 *   2b. BUILD EXCLUSIVE CONDITIONS - buildExclusiveConditions
 *   3.  EXPAND DE MORGAN ORs       - expandExclusiveOrs (exclusive.ts)
 *   4.  COMPUTE STATE COMBINATIONS - computeStateCombinations
 *   5.  CALL HANDLERS              - run style handlers for each snapshot
 *   6.  MERGE BY VALUE             - mergeByValue (index.ts)
 *   7.  MATERIALIZE CSS            - conditionToCSS + materializeComputedRule
 *
 * Simplification (`simplifyCondition`) runs inside most stages; calls are
 * memoized by condition unique-id. The post-pass in `runPipeline` dedupes
 * identical rules and puts each rule after the ones it has to win over, such as
 * a `@starting-style` rule after the normal ones.
 */

import { Lru } from '../parser/lru';
import { isMisusedReservedState } from '../parser/state-key';
import type { StateParserContext } from '../states';
import {
  createStateParserContext,
  extractLocalPredefinedStates,
} from '../states';
import { getStyleHandlers } from '../styles';
import { handlerInputs } from '../styles/create-handler';
import type { Styles } from '../styles/types';
import { getWeakerNames } from '../styles/weaker-names';
import { dropEmptyValue, isDeclarationValue } from '../utils/empty-values';
import { isSelector } from '../utils/is-selector';
import { readStateMap } from '../utils/read-state-map';
import {
  ELEMENT_REFERENCE,
  pseudoElementIndex,
  rootStateIndex,
  skipSelectorLiteral,
  splitSelectorsSafely,
} from '../utils/selector-transform';
import { DEFAULT_STATE, FLOOR_STATE } from '../utils/state-map';
import { toSnakeCase } from '../utils/string';
import type {
  AnyStyleHandler,
  StyleMap,
  StyleValue,
  StyleValueStateMap,
} from '../utils/styles';
import { stringifyStyles } from '../utils/styles';

import type { ConditionNode } from './conditions';
import { and, getConditionUniqueId, or, trueCondition } from './conditions';
import type { ExclusiveStyleEntry } from './exclusive';
import {
  addUnsetRemainder,
  buildExclusiveConditions,
  expandExclusiveOrs,
  expandOrConditions,
  extractCompoundStates,
  isValueMapping,
  mergeEntriesByValue,
  parseStyleEntries,
} from './exclusive';
import type { CSSRule, SelectorVariant } from './materialize-types';
import {
  branchToCSS,
  buildAtRulesFromVariant,
  conditionToCSS,
  mergeVariantsIntoSelectorGroups,
  optimizeGroups,
  parentGroupsToCSS,
  rootGroupsToStateCSS,
  rootStateToPrefix,
  selectorGroupToCSS,
  wrapWhere,
} from './materialize';
import { parseStateKey } from './parseStateKey';
import type { PseudoElementTarget } from './pseudo-element-states';
import { pseudoElementMismatch } from './pseudo-element-states';
import { simplifyCondition } from './simplify';
import { emitWarning } from './warnings';

/** Any uppercase letter — a CSS property name should never contain one. */
const RE_UPPER_CASE = /[A-Z]/;

/** Added to the `order` of `@starting-style` rules: more than any state has. */
const STARTING_ORDER = 1e6;

/** Makes all `__` floors of a rule count less than one step of its `level`. */
const FLOORS_LIMIT = 1e3;

// ============================================================================
// Types
// ============================================================================

/** One CSS rule. */
export interface StyleResult {
  selector: string;
  declarations: string;
  atRules?: string[];
  needsClassName?: boolean;
  rootPrefix?: string;
  /** When true, declarations are wrapped in @starting-style { ... } inside the selector rule */
  startingStyle?: boolean;
  /**
   * Rules with the same selector and at-rules merge into one only when their
   * `layer` is the same too: a rule in a later layer has to stay after a
   * rule between them (a `__` floor it layers over). Unset for the first
   * layer, which is all most styles have.
   */
  layer?: number;
}

/** Rules without a selector of their own: the caller gives them a class. */
export interface RenderResult {
  rules: StyleResult[];
}

interface ComputedRule {
  condition: ConditionNode;
  /** A list value is a fallback chain: one declaration per entry, in order. */
  declarations: Record<string, string | string[]>;
  selectorSuffix: string;
  /**
   * Cascade order hint (source priority of the highest-priority style entry
   * that contributed to this rule). Higher = should appear later in the
   * stylesheet so it wins the cascade. Used to emit `__` fallback floor rules
   * before the higher-priority rules that layer over them, since `:where()`
   * makes all rules share specificity and source order decides the winner.
   */
  order: number;
  /**
   * How many of the contributing entries are `__` floors. Rules overlap only
   * through floors, and of the rules that match in a state, the one to win
   * carries the fewest: a floor stands in only where its style has no state
   * that holds. So a handler emits its rules with more floors first
   * (`floorsFirst`), and never merges one with a rule that has fewer.
   */
  floors: number;
}

/**
 * Put a handler's rules that carry more `__` floors first, keeping the order
 * of the rest.
 *
 * The post-pass then sorts all rules by `order`, stably. A rule with more
 * floors never has a higher `order` than one it overlaps (it has a floor, at
 * priority 0, where the other has a state), so it stays first. Only this
 * handler's rules move: where they sit among other handlers' rules is as
 * before.
 */
function floorsFirst(rules: ComputedRule[]): ComputedRule[] {
  return rules.some((rule) => rule.floors > 0)
    ? [...rules].sort((a, b) => b.floors - a.floors)
    : rules;
}

// ============================================================================
// Caching
// ============================================================================

const pipelineCache = new Lru<string, CSSRule[]>(5000);

/**
 * Check if a cache key exists in the pipeline cache.
 * Used by renderStylesForChunk to avoid building filtered styles on cache hit.
 */
export function hasPipelineCacheEntry(cacheKey: string): boolean {
  return pipelineCache.get(cacheKey) !== undefined;
}

/**
 * Clear the pipeline cache (for testing)
 */
export function clearPipelineCache(): void {
  pipelineCache.clear();
}

// ============================================================================
// Pipeline Implementation
// ============================================================================

/**
 * `pseudoElementRoot` renders for a selector-mode base that ends in a
 * pseudo-element (`.card::before`): its root states describe the
 * pseudo-element, and each rule records where the base's pseudo-element goes
 * (`CSSRule.pseudoElementAt`).
 */
function runPipeline(
  styles: Styles,
  parserContext: StateParserContext,
  pseudoElementRoot = false,
): CSSRule[] {
  const allRules: CSSRule[] = [];

  // Process styles recursively (including nested selectors)
  processStyles(styles, '', parserContext, allRules, pseudoElementRoot);

  // Order rules by their cascade order hint (ascending source priority) so
  // higher-priority rules come later and win. This is load-bearing once
  // selector specificity is equalized via `:where()`: `__` fallback floor
  // rules (low order) must precede the higher-priority rules that layer over
  // them, `@starting-style` rules must follow the normal ones, and a longhand
  // its shorthand. The sort is stable, so equal-order rules keep their emission
  // order. Mutually-exclusive rules are unaffected by ordering.
  const rules = assignLayers(
    dropRepeatedRules(allRules.sort((a, b) => a.order - b.order)),
  );

  if (rules.some((rule) => rule.layer)) layeredRules.add(rules);

  return rules;
}

/**
 * The rule lists where some rule has a `layer`. Few do, so `renderStyles`
 * copies the field only for these.
 */
const layeredRules = new WeakSet<CSSRule[]>();

/**
 * Mark the rules that must not merge with an earlier rule of the same
 * selector (`CSSRule.layer`).
 *
 * Rules that share a selector and at-rules are merged into one, at the first
 * one's place (`mergeStyleResults`, `formatRules`, `SheetManager`). That moves
 * a rule in front of every rule between the two. It matters when one of those
 * has a lower `level` in the same `source`: a rule of the same handler that
 * carries more `__` floors, or a rule of a shorthand. The moved rule has to win
 * over it, so it starts a new layer for its selector, and later rules with that
 * selector join the new layer.
 */
function assignLayers(rules: CSSRule[]): CSSRule[] {
  if (!rules.some((rule) => rule.level)) return rules;

  // Per selector, its latest layer and where that layer's merged rule sits.
  const layers = new Map<string, { layer: number; at: number }>();
  // Where the merged rule of each rule so far sits.
  const places: number[] = [];

  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i];
    const key = `${rule.atRules?.join('|') ?? ''}|${Array.isArray(rule.selector) ? rule.selector.join('|||') : rule.selector}|${rule.rootPrefix || ''}|${rule.startingStyle}`;
    let slot = layers.get(key);

    if (
      !slot ||
      rules.some(
        ({ level, source }, j) =>
          source === rule.source &&
          level! < rule.level! &&
          places[j] > slot!.at,
      )
    ) {
      slot = { layer: slot ? slot.layer + 1 : 0, at: i };
      layers.set(key, slot);
    }

    if (slot.layer) rule.layer = slot.layer;
    places.push(slot.at);
  }

  return rules;
}

/**
 * Of identical rules, keep the last. It overrides every rule between it and
 * the earlier ones, so dropping those changes nothing; dropping the last
 * instead would hand its states to a rule in between, such as a `__` floor.
 */
function dropRepeatedRules(rules: CSSRule[]): CSSRule[] {
  if (rules.length <= 1) return rules;

  const seen = new Set<string>();
  const kept: CSSRule[] = [];

  for (let i = rules.length - 1; i >= 0; i--) {
    const rule = rules[i];
    const key = `${rule.selector}|${rule.declarations}|${rule.atRules?.join('|') ?? ''}|${rule.rootPrefix || ''}|${rule.startingStyle}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(rule);
  }

  return kept.length === rules.length ? rules : kept.reverse();
}

/**
 * Process styles at a given nesting level.
 *
 * Splits keys into nested-selector keys and style-handler keys, recurses
 * into nested selectors, then runs the per-handler stages 1–7 over the
 * style keys.
 */
function processStyles(
  styles: Styles,
  selectorSuffix: string,
  parserContext: StateParserContext,
  allRules: CSSRule[],
  pseudoElementRoot: boolean,
): void {
  const keys = Object.keys(styles);

  // Separate selector keys from style keys.
  // Skip @keyframes (processed separately) and other @-prefixed keys
  // (predefined states), which are not handler entries.
  const selectorKeys: string[] = [];
  const styleKeys: string[] = [];
  for (const key of keys) {
    if (isSelector(key)) {
      selectorKeys.push(key);
      continue;
    }
    if (key.startsWith('@')) continue;

    // Reject top-level pseudo-class / pseudo-element keys like ':hover',
    // '::before', ':has(...)'. These are not valid Tasty style keys —
    // pseudo-states belong inside a value map (e.g. `color: { ':hover': '...' }`),
    // and nested-declaration form requires an `&` prefix (e.g. `'&:hover': {…}`).
    // Without `&`, a key like ':hover' falls through to a generic style
    // handler and produces malformed CSS, so we drop it and warn in dev.
    if (key.startsWith(':')) {
      emitWarning(
        'INVALID_TOP_LEVEL_PSEUDO_KEY',
        `Style key "${key}" starts with ':' which is not a valid Tasty style key. ` +
          `Use "&${key}" for nested-selector form, or move the state into a value map ` +
          `(e.g. \`{ color: { '${key}': value } }\`). The key has been ignored.`,
      );
      continue;
    }

    styleKeys.push(key);
  }

  // Process nested selectors first
  processNestedSelectors(
    styles,
    selectorKeys,
    selectorSuffix,
    parserContext,
    allRules,
    pseudoElementRoot,
  );

  // Process the handler queue for this level's style keys
  const handlerQueue = buildHandlerQueue(styleKeys, styles);
  processHandlerQueue(
    handlerQueue,
    selectorSuffix,
    parserContext,
    allRules,
    pseudoElementRoot,
  );
}

/**
 * Recurse into nested selector keys. Each nested key may expand into multiple
 * suffixes (comma-separated patterns); each suffix is processed independently
 * with the parent's parser context augmented for sub-element scope.
 */
function processNestedSelectors(
  styles: Styles,
  selectorKeys: string[],
  selectorSuffix: string,
  parserContext: StateParserContext,
  allRules: CSSRule[],
  pseudoElementRoot: boolean,
): void {
  for (const key of selectorKeys) {
    const nestedStyles = styles[key] as Styles;
    if (!nestedStyles || typeof nestedStyles !== 'object') continue;

    // Get all selectors (handles comma-separated patterns)
    const suffixes = getAllSelectors(key, nestedStyles);
    if (!suffixes) continue; // Invalid selector, skip

    // Remove $ from nested styles
    const { $: _$, ...cleanedStyles } = nestedStyles;

    // Extract local predefined states scoped to this sub-element
    const subLocalStates = extractLocalPredefinedStates(cleanedStyles);
    const hasSubStates = Object.keys(subLocalStates).length > 0;
    const subContext: StateParserContext = {
      ...parserContext,
      isSubElement: true,
      localPredefinedStates: hasSubStates
        ? { ...parserContext.localPredefinedStates, ...subLocalStates }
        : parserContext.localPredefinedStates,
    };

    // Process for each selector (multiple selectors = same styles applied to each)
    for (const suffix of suffixes) {
      processStyles(
        cleanedStyles,
        selectorSuffix + suffix,
        subContext,
        allRules,
        pseudoElementRoot,
      );
    }
  }
}

/**
 * Run the per-handler pipeline (stages 1–7) over a handler queue and append
 * the resulting CSS rules to `allRules`.
 */
function processHandlerQueue(
  handlerQueue: QueuedHandler[],
  selectorSuffix: string,
  parserContext: StateParserContext,
  allRules: CSSRule[],
  pseudoElementRoot: boolean,
): void {
  // Own states describe a pseudo-element when the suffix ends in one
  // (`a::before`, `@::marker`, an `&::after` key).
  const target: PseudoElementTarget = {
    own: pseudoElementIndex(selectorSuffix) < selectorSuffix.length,
    root: pseudoElementRoot,
  };

  // The shorthands and longhands of a selector share one source.
  const family = -1 - allRules.length;

  for (const {
    handler,
    inputs,
    styleMap,
    stateMaps,
    level,
    rules,
    shorthands,
  } of handlerQueue) {
    // State-free handlers have exactly one unconditional snapshot. Avoid the
    // exclusive-condition and Cartesian-product pipeline in this common case.
    const stateSnapshots = stateMaps
      ? computeStateCombinations(
          buildExclusivesForHandler(inputs, styleMap, parserContext, target),
          inputs,
        )
      : [
          {
            condition: trueCondition(),
            values: styleMap as Record<string, StyleValue>,
            order: 0,
            floors: 0,
          },
        ];

    // Stage 5: Call handler for each snapshot
    const computedRules = invokeHandler(
      handler,
      stateSnapshots,
      selectorSuffix,
    );

    // Stage 6: Merge rules with identical CSS output
    const mergedRules = floorsFirst(mergeByValue(computedRules, stateMaps > 1));

    // Stage 7: Materialize to CSS
    const isRanked = rules || mergedRules.some((rule) => rule.floors > 0);
    const source = rules ? family : allRules.length;

    for (const rule of mergedRules) {
      const cssRules = materializeComputedRule(rule, pseudoElementRoot);

      // What `assignLayers` needs to keep a rule after those it wins over.
      if (isRanked) {
        for (const cssRule of cssRules) {
          cssRule.level =
            level +
            (cssRule.startingStyle ? 0.5 : 0) -
            rule.floors / FLOORS_LIMIT;
          cssRule.source = source;
          rules?.push([rule.condition, cssRule]);
        }
      }

      allRules.push(...cssRules);
    }

    if (level) raiseLonghand(rules!, [...shorthands!].flat());
  }
}

/**
 * Put all rules of a longhand after those of its shorthands, when a state of
 * one of them would reset it.
 */
function raiseLonghand(rules: OrderedRule[], outerRules: OrderedRule[]): void {
  const isReset = outerRules.some(([outer, { order }]) =>
    rules.some(
      ([inner, rule]) =>
        order > rule.order &&
        simplifyCondition(and(outer, inner)).kind !== 'false',
    ),
  );

  if (isReset) {
    const after = Math.max(...outerRules.map(([, { order }]) => order));
    for (const [, rule] of rules) rule.order += after;
  }
}

/**
 * Stages 0–3 for a single handler: take the handler's looked-up style names,
 * resolve each style's value map into a list of mutually-exclusive entries.
 * Simple non-mapping values produce a single TRUE-conditioned entry.
 *
 * When the handler has several styles set, a map without the default state `_`
 * also gets an `unset` entry for the states it leaves out, so the other styles
 * render there too (see `addUnsetRemainder`).
 */
function buildExclusivesForHandler(
  inputs: readonly string[],
  styleMap: StyleMap,
  parserContext: StateParserContext,
  target: PseudoElementTarget,
): Map<string, ExclusiveStyleEntry[]> {
  const exclusiveByStyle = new Map<string, ExclusiveStyleEntry[]>();

  // With one style set there is nothing else to render outside its states.
  let setStyles = 0;
  for (const styleName of inputs) {
    if (styleMap[styleName] !== undefined) setStyles++;
  }
  const coverUnsetStates = setStyles > 1;

  for (const styleName of inputs) {
    const value = styleMap[styleName];
    if (value === undefined) continue;

    if (isValueMapping(value)) {
      const valueMap = readStateMap(value, styleName);

      // Stage 0: Eliminate redundant compound state dimensions before parsing.
      // E.g. { _: A, '@dark': B, '@hc': A, '@dark & @hc': B }
      // reduces to { _: A, '@dark': B } because @hc is irrelevant.
      const reduced = extractCompoundStates(
        target.own || target.root
          ? dropPseudoElementMismatches(
              styleName,
              valueMap,
              parserContext,
              target,
            )
          : valueMap,
      );

      // Stage 1: Parse entries from value mapping.
      const parsed = parseStyleEntries(styleName, reduced, (stateKey) =>
        parseStateKey(stateKey, { context: parserContext }),
      );

      // Stage 1b: Merge same-value entries before exclusive expansion to
      // prevent combinatorial blowup (e.g. @dark and @dark & @high-contrast
      // mapping to the same color). Merges happen only when provably safe
      // with respect to intermediate-priority entries, so the authored
      // cascade is preserved.
      const merged = mergeEntriesByValue(parsed);

      // A map without a default leaves states unset. Give them an entry, so
      // the handler's other styles render there too.
      const covering = coverUnsetStates
        ? addUnsetRemainder(merged, styleName)
        : merged;

      // Stage 2a: Expand user OR conditions into exclusive branches
      // (`A | B | C` becomes `A`, `B & !A`, `C & !A & !B`).
      const expanded = expandOrConditions(covering);

      // Stage 2b: Build exclusive conditions across all entries.
      const exclusive = buildExclusiveConditions(expanded);

      // Stage 3: Expand De Morgan ORs from negation into at-rule-aware
      // exclusive branches. `!A | !B` → `!A`, `A & !B`. Each branch keeps
      // the correct at-rule context.
      const fullyExpanded = expandExclusiveOrs(exclusive);
      exclusiveByStyle.set(styleName, fullyExpanded);
    } else {
      // Simple value — single entry with TRUE condition.
      exclusiveByStyle.set(styleName, [
        {
          styleKey: styleName,
          stateKey: DEFAULT_STATE,
          value,
          condition: trueCondition(),
          priority: 0,
          exclusiveCondition: trueCondition(),
        },
      ]);
    }
  }

  return exclusiveByStyle;
}

/**
 * Remove the state keys that test something a pseudo-element target has
 * none of (`@own([open])` on `a::before`), with a warning. They could never
 * match, and their negation would hide the default.
 */
function dropPseudoElementMismatches(
  styleName: string,
  valueMap: Record<string, StyleValue>,
  parserContext: StateParserContext,
  target: PseudoElementTarget,
): Record<string, StyleValue> {
  let kept: Record<string, StyleValue> | undefined;

  for (const stateKey of Object.keys(valueMap)) {
    if (
      stateKey === DEFAULT_STATE ||
      stateKey === FLOOR_STATE ||
      isMisusedReservedState(stateKey)
    ) {
      continue;
    }

    const mismatch = pseudoElementMismatch(
      parseStateKey(stateKey, { context: parserContext }),
      target,
    );
    if (!mismatch) continue;

    emitWarning(
      'PSEUDO_ELEMENT_STATE_IGNORED',
      `State "${stateKey}" (in "${styleName}") applies to a pseudo-element, ` +
        `which has no ${mismatch}, so it can never match. The state has been ` +
        `ignored. To condition on the element the pseudo-element belongs to, ` +
        `write it in the selector before the pseudo-element.`,
    );
    kept ??= { ...valueMap };
    delete kept[stateKey];
  }

  return kept ?? valueMap;
}

/**
 * Stage 5: invoke the handler for each state snapshot and translate its
 * return value into ComputedRule entries (one per declaration set, fanned
 * out across any `$` selector suffixes the handler returns).
 */
function invokeHandler(
  handler: AnyStyleHandler,
  stateSnapshots: ReturnType<typeof computeStateCombinations>,
  selectorSuffix: string,
): ComputedRule[] {
  const computedRules: ComputedRule[] = [];

  for (const snapshot of stateSnapshots) {
    const result = handler(snapshot.values as StyleValueStateMap);
    if (!result) continue;

    // Handler may return single or array
    const results = Array.isArray(result) ? result : [result];

    for (const r of results) {
      if (!r || typeof r !== 'object') continue;

      const { $, ...styleProps } = r;
      const declarations: Record<string, string | string[]> = {};

      for (const [prop, val] of Object.entries(styleProps)) {
        if (RE_UPPER_CASE.test(prop) && !prop.startsWith('--')) {
          // Custom properties are case-sensitive, hence the `--` exemption. Not
          // auto-corrected: silently rewriting a name is worse than a warning,
          // and no type can catch a non-literal return.
          emitWarning(
            'HANDLER_CAMEL_CASE_KEY',
            `A style handler returned "${prop}". CSS property names must be ` +
              `kebab-case ("${toSnakeCase(prop)}"). The declaration was ` +
              `emitted verbatim and the browser will ignore it.`,
          );
        }

        if (Array.isArray(val)) {
          // A fallback chain (`['-webkit-fill-available', 'stretch']`): each
          // entry is emitted as its own declaration, in order, so the browser
          // keeps the last one it supports. Stringifying the array would emit
          // one comma-joined value that no browser accepts.
          const chain = val.filter(isDeclarationValue).map((v) => String(v));
          if (chain.length) {
            declarations[prop] = chain.length === 1 ? chain[0] : chain;
          }
        } else if (isDeclarationValue(val)) {
          declarations[prop] = String(val);
        }
      }

      if (Object.keys(declarations).length === 0) continue;

      // Handle $ suffixes
      const suffixes = $
        ? (Array.isArray($) ? $ : [$]).map(
            (s) => selectorSuffix + normalizeSelectorSuffix(String(s)),
          )
        : [selectorSuffix];

      for (const suffix of suffixes) {
        computedRules.push({
          condition: snapshot.condition,
          declarations,
          selectorSuffix: suffix,
          order: snapshot.order,
          floors: snapshot.floors,
        });
      }
    }
  }

  return computedRules;
}

// ============================================================================
// Helper Functions
// ============================================================================

export { isSelector } from '../utils/is-selector';

/**
 * Result of processing a selector affix ($) pattern.
 *
 * @example
 * // Valid result with multiple selectors
 * { valid: true, selectors: ['> [data-element="Cell"]', ' [data-element="Body"] > [data-element="Cell"]'] }
 *
 * // Invalid result with error message
 * { valid: false, reason: 'Selector affix "+" targets elements outside the root scope.' }
 */
type AffixResult =
  { valid: true; selectors: string[] } | { valid: false; reason: string };

/**
 * Get all selector suffixes for a sub-element key.
 *
 * Handles three types of selector keys:
 * - `&` prefix: Raw selector suffix (e.g., `&:hover` → `:hover`)
 * - `.` prefix: Class selector (e.g., `.active` → ` .active`)
 * - Uppercase: Sub-element with optional `$` affix pattern
 *
 * @param key - The sub-element key (e.g., 'Label', '&:hover', '.active')
 * @param styles - The styles object, may contain `$` property for selector affix
 * @returns Array of selector suffixes, or null if invalid (with console warning)
 *
 * @example
 * getAllSelectors('Label', {})
 * // → [' [data-element="Label"]']
 *
 * getAllSelectors('Cell', { $: '>, >Body>' })
 * // → ['> [data-element="Cell"]', ' [data-element="Body"] > [data-element="Cell"]']
 */
function getAllSelectors(key: string, styles?: Styles): string[] | null {
  if (key.startsWith('&') || key.startsWith('.')) {
    return splitSelectorsSafely(key).map((selector) => {
      // Comments can precede a later branch's nesting reference.
      const part = selector.replace(/^(?:\/\*[\s\S]*?\*\/\s*)+/, '');
      return part.startsWith('&') ? part.slice(1) : ` ${part}`;
    });
  }

  if (/^[A-Z]/.test(key)) {
    const affix = styles?.$;
    if (affix !== undefined) {
      const result = processAffix(String(affix), key);
      if (!result.valid) {
        emitWarning('INVALID_SELECTOR_AFFIX', result.reason);
        return null;
      }
      return result.selectors;
    }
    return [` [data-element="${key}"]`];
  }

  return null;
}

/**
 * Process selector affix pattern and return selector(s)
 *
 * Supports:
 * - Direct child: '>'
 * - Chained elements: '>Body>Row>'
 * - HTML tags (no key injection): 'h1', '>ul>li', 'button:hover'
 * - Universal selector: '*', 'h1 *'
 * - Pseudo-elements on root: '::before'
 * - Pseudo on sub-element: '@::before', '>@:hover'
 * - Classes: '.active', '>@.active'
 * - Multiple selectors: '>, >Body>'
 * - Sibling combinators (after element): '>Item+', '>Item~'
 */
function processAffix(affix: string, key: string): AffixResult {
  const trimmed = affix.trim();

  // Empty = default behavior (descendant selector with key)
  if (!trimmed) {
    return { valid: true, selectors: [` [data-element="${key}"]`] };
  }

  const patterns = splitSelectorsSafely(trimmed);
  const selectors: string[] = [];

  for (const pattern of patterns) {
    const validation = validatePattern(pattern);
    if (!validation.valid) {
      return validation;
    }

    const selector = processSinglePattern(pattern, key);
    selectors.push(selector);
  }

  return { valid: true, selectors };
}

/**
 * Recognized token patterns for selector affix validation.
 *
 * These patterns are used to tokenize and validate `$` affix strings.
 * Order matters: more specific patterns must come first to avoid
 * partial matches (e.g., `::before` must match before `:` alone).
 *
 * Unrecognized tokens (like `#id`, `*`, or numbers) will cause validation to fail.
 */
const VALID_TOKEN_PATTERNS = [
  /^[>+~]/, // Combinators: >, +, ~
  /^\*/, // Universal selector (*)
  ELEMENT_REFERENCE,
  /^@/, // @ placeholder for key injection position
  /^::?-?[a-z][a-z0-9-]*(?:\([^)]*\))?/, // Pseudo-elements/classes (:hover, ::before, :not(.x), ::-webkit-slider-thumb)
  /^\.[a-zA-Z_-][a-zA-Z0-9_-]*/, // Class selectors (.active, .is-open)
  /^\[[^\]]+\]/, // Attribute selectors ([type="text"], [role])
  /^[a-z][a-z0-9-]*/, // HTML tag names (a, div, button, my-component)
  /^\s+/, // Whitespace (ignored during parsing)
  /^&/, // Root reference (stripped: every selector starts at the root)
];

/**
 * Scan a pattern for unrecognized tokens.
 *
 * Iterates through the pattern, consuming recognized tokens until
 * either the pattern is fully consumed (valid) or an unrecognized
 * character sequence is found (invalid).
 *
 * @param pattern - The selector pattern to validate
 * @returns The first unrecognized token found, or null if all tokens are valid
 *
 * @example
 * findUnrecognizedTokens('>Body>Row>') // → null (valid)
 * findUnrecognizedTokens('123')         // → '123' (invalid)
 * findUnrecognizedTokens('#myId')       // → '#' (invalid)
 */
function findUnrecognizedTokens(pattern: string): string | null {
  let remaining = pattern;

  while (remaining.length > 0) {
    let matched = false;

    for (const regex of VALID_TOKEN_PATTERNS) {
      const match = remaining.match(regex);
      if (match) {
        remaining = remaining.slice(match[0].length);
        matched = true;
        break;
      }
    }

    if (!matched) {
      // Found unrecognized content - extract the problematic part
      const unrecognized = remaining.match(/^[^\s>+~@.:[\]A-Z]+/);
      return unrecognized ? unrecognized[0] : remaining[0];
    }
  }

  return null;
}

/**
 * Validate a selector pattern for structural correctness.
 *
 * Checks for:
 * 1. Out-of-scope selectors: Patterns starting with `+` or `~` target siblings
 *    of the root element, which is outside the component's DOM scope.
 * 2. Consecutive combinators: Patterns like `>>` or `>+` are malformed CSS.
 * 3. Unrecognized tokens: Characters/sequences not matching valid CSS selectors.
 *
 * @param pattern - A single selector pattern (already split by comma)
 * @returns AffixResult indicating validity and error reason if invalid
 *
 * @example
 * validatePattern('>Body>Row>')  // → { valid: true, selectors: [] }
 * validatePattern('+')           // → { valid: false, reason: '...outside root scope...' }
 * validatePattern('>>')          // → { valid: false, reason: '...consecutive combinators...' }
 */
function validatePattern(pattern: string): AffixResult {
  const trimmed = pattern.trim();

  // Patterns starting with + or ~ target siblings of the root element,
  // which is outside the component's scope. Valid sibling patterns must
  // be preceded by an element: ">Item+", ">Item~"
  if (/^[+~]/.test(trimmed)) {
    return {
      valid: false,
      reason:
        `Selector affix "${pattern}" targets elements outside the root scope. ` +
        `Sibling selectors (+, ~) must be preceded by an element inside the root. ` +
        `Use ">Element+" or ">Element~" instead.`,
    };
  }

  // Check for consecutive combinators
  if (/[>+~]{2,}/.test(trimmed.replace(/\s+/g, ''))) {
    return {
      valid: false,
      reason: `Selector affix "${pattern}" contains consecutive combinators.`,
    };
  }

  // Check for unrecognized tokens (e.g., lowercase text like "foo")
  const unrecognized = findUnrecognizedTokens(trimmed);
  if (unrecognized) {
    return {
      valid: false,
      reason:
        `Selector affix "${pattern}" contains unrecognized token "${unrecognized}". ` +
        `Valid tokens: combinators (>, +, ~), element names (Uppercase), ` +
        `@ placeholder, pseudo (:hover, ::before), class (.name), attribute ([attr]).`,
    };
  }

  return { valid: true, selectors: [] };
}

/**
 * Process a single selector pattern into a CSS selector suffix.
 *
 * This is the main transformation function that converts a `$` affix pattern
 * into a valid CSS selector suffix. It handles:
 *
 * 1. `@` placeholder replacement with `[data-element="key"]`
 * 2. Key injection based on pattern ending (see `shouldInjectKey`)
 * 3. Proper spacing for descendant vs direct child selectors
 *
 * @param pattern - A single validated selector pattern
 * @param key - The sub-element key to inject (e.g., 'Label', 'Cell')
 * @returns CSS selector suffix ready to append to the root selector
 *
 * @example
 * processSinglePattern('>', 'Row')
 * // → '> [data-element="Row"]'
 *
 * processSinglePattern('>Body>Row>', 'Cell')
 * // → '> [data-element="Body"] > [data-element="Row"] > [data-element="Cell"]'
 *
 * processSinglePattern('&::before', 'Before')
 * // → '::before' (& attaches pseudo directly to root, no key injection)
 *
 * processSinglePattern('>@:hover', 'Item')
 * // → '> [data-element="Item"]:hover'
 */
function processSinglePattern(pattern: string, key: string): string {
  // Explicit & means "attach directly to root" (no space prefix)
  const startsWithAmpersand = pattern.startsWith('&');
  const normalized = (startsWithAmpersand ? pattern.slice(1) : pattern).trim();

  if (!normalized) {
    return ` [data-element="${key}"]`;
  }

  // Pseudo-elements/classes at start (used for @ placeholder branch only)
  const startsWithPseudo = /^::?[a-z]/.test(normalized);

  // Transform the pattern: convert element names and normalize spacing
  let result = transformPattern(normalized);

  // Handle @ placeholder: explicit key injection position
  if (result.includes('@')) {
    // Remove space between @ and following class/pseudo for proper attachment
    // e.g., "@ .active" → "[el].active", but "@ > span" → "[el] > span"
    result = result.replace(/@ (?=[.:])/g, '@');
    result = result.replace(/@/g, `[data-element="${key}"]`);

    if (!startsWithPseudo && !result.startsWith(' ')) {
      result = ' ' + result;
    }
    return result;
  }

  // Auto-inject key based on pattern ending (see shouldInjectKey for rules)
  if (shouldInjectKey(normalized, key)) {
    result = result + ' ' + `[data-element="${key}"]`;
  }

  // & prefix skips space so the suffix attaches directly to the root selector
  if (!startsWithAmpersand && !result.startsWith(' ')) {
    result = ' ' + result;
  }

  return result;
}

/**
 * Transform a selector pattern by converting element names and normalizing spacing.
 *
 * This is a character-by-character tokenizer that:
 * - Converts uppercase names to `[data-element="Name"]` selectors
 * - Adds proper spacing around combinators (>, +, ~)
 * - Preserves lowercase tags, classes, pseudos, and attributes as-is
 * - Keeps @ placeholder for later replacement
 *
 * The tokenizer handles these token types in order:
 * 1. Whitespace (skipped)
 * 2. Combinators: >, +, ~ (add surrounding spaces)
 * 3. Universal selector: * (keep as-is with spacing)
 * 4. Uppercase names: Body, Row (convert to [data-element="..."])
 * 5. @ placeholder (keep for later replacement)
 * 6. Pseudo: :hover, ::before (attach to previous token)
 * 7. Tags: a, div, button (keep as-is with spacing)
 * 8. Classes: .active (attach to previous element/tag/placeholder)
 * 9. Attributes: [type="text"] (keep as-is)
 *
 * @param pattern - The raw selector pattern to transform
 * @returns Transformed pattern with proper CSS selector syntax
 *
 * @example
 * transformPattern('>Body>Row>')
 * // → '> [data-element="Body"] > [data-element="Row"] >'
 *
 * transformPattern('button.primary:hover')
 * // → 'button.primary:hover'
 */
function transformPattern(pattern: string): string {
  let result = '';
  let lastCh = '';
  let i = 0;

  while (i < pattern.length) {
    const char = pattern[i];

    if (/\s/.test(char)) {
      i++;
      continue;
    }

    if (/[>+~]/.test(char)) {
      if (result && lastCh !== ' ') {
        result += ' ';
      }
      result += char;
      lastCh = char;
      i++;
      continue;
    }

    if (char === '*') {
      if (result && lastCh !== ' ') {
        result += ' ';
      }
      result += '*';
      lastCh = '*';
      i++;
      continue;
    }

    if (/[A-Z]/.test(char)) {
      const name = ELEMENT_REFERENCE.exec(pattern.slice(i))![0];
      i += name.length;
      if (result && lastCh !== ' ') {
        result += ' ';
      }
      result += `[data-element="${name}"]`;
      lastCh = ']';
      continue;
    }

    if (char === '@') {
      if (result && lastCh !== ' ') {
        result += ' ';
      }
      result += '@';
      lastCh = '@';
      i++;
      continue;
    }

    if (char === ':') {
      const pseudoStart = i;
      while (
        i < pattern.length &&
        !/[\s>+~,@]/.test(pattern[i]) &&
        !/[A-Z]/.test(pattern[i])
      ) {
        i++;
      }
      const segment = pattern.slice(pseudoStart, i);
      result += segment;
      lastCh = segment[segment.length - 1] || lastCh;
      continue;
    }

    if (/[a-z]/.test(char)) {
      const tagStart = i;
      while (i < pattern.length && /[a-z0-9-]/.test(pattern[i])) {
        i++;
      }
      if (result && lastCh !== ' ') {
        result += ' ';
      }
      const segment = pattern.slice(tagStart, i);
      result += segment;
      lastCh = segment[segment.length - 1] || lastCh;
      continue;
    }

    if (char === '.') {
      const attachToLast =
        lastCh === ']' || lastCh === '@' || /[a-zA-Z0-9-]/.test(lastCh);
      if (result && !attachToLast && lastCh !== ' ') {
        result += ' ';
      }
      const clsStart = i;
      i++;
      while (i < pattern.length && /[a-zA-Z0-9_-]/.test(pattern[i])) {
        i++;
      }
      const segment = pattern.slice(clsStart, i);
      result += segment;
      lastCh = segment[segment.length - 1] || lastCh;
      continue;
    }

    if (char === '[') {
      const attachToLast =
        lastCh === ']' || lastCh === '@' || /[a-zA-Z0-9-]/.test(lastCh);
      if (result && !attachToLast && lastCh !== ' ') {
        result += ' ';
      }
      const attrStart = i;
      let depth = 0;
      while (i < pattern.length) {
        if (pattern[i] === '[') depth++;
        if (pattern[i] === ']') depth--;
        i++;
        if (depth === 0) break;
      }
      result += pattern.slice(attrStart, i);
      lastCh = ']';
      continue;
    }

    result += char;
    lastCh = char;
    i++;
  }

  return result;
}

/**
 * Determine if the sub-element key should be auto-injected based on pattern ending.
 *
 * Key injection rules (when no @ placeholder is present):
 *
 * | Pattern Ending | Inject Key? | Example | Result |
 * |----------------|-------------|---------|--------|
 * | Combinator (>, +, ~) | Yes | `'>Body>'` | `> [data-element="Body"] > [el]` |
 * | Uppercase element | Yes | `'>Body>Row'` | `> [el1] > [el2] [key]` |
 * | Lowercase tag | No | `'h1'` | ` h1` |
 * | Universal (*) | No | `'h1 *'` | ` h1 *` |
 * | Pseudo (:hover, ::before) | No | `'::before'` | `::before` |
 * | Class (.active) | No | `'.active'` | `.active` |
 * | Attribute ([type]) | No | `'[type="text"]'` | `[type="text"]` |
 *
 * @param pattern - The normalized pattern (after stripping &)
 * @param key - The sub-element key being styled. If the trailing element name
 *              equals this key, it acts as an explicit placeholder for the key
 *              (same role as `@`) and no auto-injection happens.
 * @returns true if key should be injected, false otherwise
 *
 * @example
 * shouldInjectKey('>', 'Key')            // → true (trailing combinator)
 * shouldInjectKey('>Body>Row', 'Key')    // → true (ends with different element)
 * shouldInjectKey('>Body>Key', 'Key')    // → false (trailing name === key)
 * shouldInjectKey('Key', 'Key')          // → false (sole element === key)
 * shouldInjectKey('h1', 'Key')           // → false (ends with tag)
 * shouldInjectKey('*', 'Key')            // → false (universal selector)
 * shouldInjectKey('::before', 'Key')     // → false (ends with pseudo)
 * shouldInjectKey('.active', 'Key')      // → false (ends with class)
 * shouldInjectKey('a:hover', 'Key')      // → false (ends with pseudo)
 * shouldInjectKey('button.primary', 'Key') // → false (ends with class)
 */
function shouldInjectKey(pattern: string, key: string): boolean {
  const trimmed = pattern.trim();

  // Rule 1: Ends with combinator → inject key after it
  // e.g., '>' → '> [data-element="Key"]'
  if (/[>+~]$/.test(trimmed)) {
    return true;
  }

  // Rule 2: Ends with uppercase element name. The lookbehind ensures we're
  // matching a standalone element name, not part of a class like .myClass.
  // If that trailing name is the sub-element's own key, it already represents
  // the target element (acts like the `@` placeholder) — no re-injection.
  // Otherwise inject the key as a descendant of the trailing element.
  // e.g., '>Body' (key=Cell)  → '> [data-element="Body"] [data-element="Cell"]'
  //       '>Body>Cell' (key=Cell) → '> [data-element="Body"] > [data-element="Cell"]'
  const trailingElement = trimmed.match(
    /(?:^|[\s>+~\]:])([A-Z][a-zA-Z0-9-]*)$/,
  );
  if (trailingElement) {
    return trailingElement[1] !== key;
  }

  // Otherwise (tags, universal *, pseudo, class, attribute) → no injection
  // The pattern is complete as-is, applying to root or a specific selector
  return false;
}

/**
 * Normalize selector suffix from $ property
 */
function normalizeSelectorSuffix(suffix: string): string {
  if (!suffix) return '';
  return suffix.startsWith('&') ? suffix.slice(1) : suffix;
}

/** A rule with its condition, to compare it with the rules of another handler. */
type OrderedRule = [ConditionNode, CSSRule];

/** A handler that has styles to handle on a selector. */
interface QueuedHandler {
  handler: AnyStyleHandler;
  /** Every style name the handler receives. */
  inputs: readonly string[];
  styleMap: StyleMap;
  /** How many of the handler's styles are state maps. */
  stateMaps: number;
  /** More than the level of its shorthands, or 0 without one. */
  level: number;
  /** Its rules, when it is the shorthand or the longhand of another handler. */
  rules?: OrderedRule[];
  /** The rules of the handlers whose styles it wins over. */
  shorthands?: Set<OrderedRule[]>;
}

/** Build handler queue from style keys */
function buildHandlerQueue(
  styleKeys: string[],
  styles: Styles,
): QueuedHandler[] {
  const queue: QueuedHandler[] = [];
  const seenHandlers = new Set<AnyStyleHandler>();
  const queueByInput = new Map<string, QueuedHandler[]>();

  for (const styleName of styleKeys) {
    for (const handler of getStyleHandlers(styleName)) {
      if (seenHandlers.has(handler)) continue;
      seenHandlers.add(handler);

      const inputs = handlerInputs(handler);
      const styleMap: StyleMap = {};
      const queued = { handler, inputs, styleMap, stateMaps: 0, level: 0 };
      queue.push(queued);

      for (const name of inputs) {
        const val = styles[name];
        if (val !== undefined) {
          const others = queueByInput.get(name);
          if (others) others.push(queued);
          else queueByInput.set(name, [queued]);

          styleMap[name] = dropEmptyValue(
            name,
            val as StyleValue | StyleValueStateMap,
          );
          if (isValueMapping(val as StyleValue | Record<string, StyleValue>)) {
            queued.stateMaps++;
          }
        }
      }
    }
  }

  return queue.length > 1 ? sortLonghands(queue, queueByInput) : queue;
}

/**
 * Put each shorthand before its longhands, and note which rules a longhand has
 * to win over: see `getWeakerNames()`. The other handlers keep their order.
 *
 * `queueByInput` counts a style that a handler only reads, because the handler
 * can write its property too: `overflow` is `hidden` for a `textOverflow`.
 */
function sortLonghands(
  queue: QueuedHandler[],
  queueByInput: Map<string, QueuedHandler[]>,
): QueuedHandler[] {
  const sorted: QueuedHandler[] = [];

  const visit = (queued: QueuedHandler): void => {
    if (queued.shorthands) return;
    queued.shorthands = new Set();

    for (const name of queued.handler.handles) {
      if (queued.styleMap[name] === undefined) continue;

      for (const weakerName of getWeakerNames(name)) {
        for (const shorthand of queueByInput.get(weakerName) ?? []) {
          if (shorthand === queued) continue;

          visit(shorthand);
          queued.rules ??= [];
          queued.shorthands.add((shorthand.rules ??= []));
          queued.level = Math.max(queued.level, shorthand.level + 1);
        }
      }
    }

    sorted.push(queued);
  };
  queue.forEach(visit);

  return sorted;
}

/**
 * Compute all valid state combinations for the styles a handler receives
 */
function computeStateCombinations(
  exclusiveByStyle: Map<string, ExclusiveStyleEntry[]>,
  inputs: readonly string[],
): {
  condition: ConditionNode;
  values: Record<string, StyleValue>;
  order: number;
  floors: number;
}[] {
  // Get entries for each style
  const entriesPerStyle = inputs.map(
    (style) => exclusiveByStyle.get(style) || [],
  );

  // Cartesian product of all combinations
  const combinations = cartesianProduct(entriesPerStyle);

  // Styles with a `__` floor that has a value.
  const floored = new Set<string>();
  for (const entries of entriesPerStyle) {
    for (const entry of entries) {
      if (entry.floor && entry.value != null) floored.add(entry.styleKey);
    }
  }

  // Build snapshots, simplifying and filtering impossible combinations
  const snapshots: {
    condition: ConditionNode;
    values: Record<string, StyleValue>;
    order: number;
    floors: number;
  }[] = [];

  for (const combo of combinations) {
    // Every style is unset here: the same as a handler with no styles set,
    // which never runs. Checked first: this condition is the costliest to
    // simplify, being the negation of every map's states.
    if (combo.every((entry) => entry.unset)) continue;

    // A state with no value leaves its style to the `__` floor. The floor's
    // own combination covers these states with the floor's value, where this
    // one would hand the handler an empty style to reset.
    if (
      combo.some((entry) => entry.value == null && floored.has(entry.styleKey))
    ) {
      continue;
    }

    // Combine all exclusive conditions with AND
    const conditions = combo.map((e) => e.exclusiveCondition);
    const combined = and(...conditions);
    const simplified = simplifyCondition(combined);

    // Skip impossible combinations
    if (simplified.kind === 'false') continue;

    // Build values map. A style whose entry is `unset` stays absent from it.
    const values: Record<string, StyleValue> = {};
    // Cascade order = highest source priority among the contributing entries.
    let order = 0;
    let floors = 0;
    for (const entry of combo) {
      if (entry.unset) continue;
      values[entry.styleKey] = entry.value;
      if (entry.floor) floors++;
      if (entry.priority > order) order = entry.priority;
    }

    snapshots.push({
      condition: simplified,
      values,
      order,
      floors,
    });
  }

  return snapshots;
}

/**
 * Cartesian product of arrays
 */
function cartesianProduct<T>(arrays: T[][]): T[][] {
  let result: T[][] = [[]];
  for (const arr of arrays) {
    if (arr.length === 0) continue;

    const next: T[][] = [];
    for (const combo of result) {
      for (const item of arr) {
        const newCombo = new Array<T>(combo.length + 1);
        for (let i = 0; i < combo.length; i++) newCombo[i] = combo[i];
        newCombo[combo.length] = item;
        next.push(newCombo);
      }
    }
    result = next;
  }
  return result;
}

const declStringCache = new WeakMap<
  Record<string, string | string[]>,
  string
>();

function stringifyDeclarations(
  decl: Record<string, string | string[]>,
): string {
  let cached = declStringCache.get(decl);
  if (cached === undefined) {
    cached = JSON.stringify(decl);
    declStringCache.set(decl, cached);
  }
  return cached;
}

/**
 * Merge rules with identical CSS output.
 *
 * `severalStateMaps` says the handler combined the entries of more than one
 * state map, so its rules with a floor can overlap rules of several states.
 */
function mergeByValue(
  rules: ComputedRule[],
  severalStateMaps: boolean,
): ComputedRule[] {
  if (rules.length <= 1) return rules;

  const groups = new Map<string, ComputedRule[]>();

  // A rule that carries a floor is emitted before the rules that layer over
  // it, and the post-pass sorts by `order`. Merged with a rule of another
  // floor count or order, a rule would move past one it must follow. With one
  // state map the rules are a floor and its mutually exclusive states, and
  // nothing sits between. Only a `@starting` value would get lost in the floor,
  // because the floor always applies.
  const tiered =
    rules.some((rule) => rule.floors > 0) &&
    (severalStateMaps ||
      rules.some((rule) =>
        getConditionUniqueId(rule.condition).includes('starting'),
      ));

  for (const rule of rules) {
    const key = `${tiered ? `${rule.floors}:${rule.order}` : ''}|${rule.selectorSuffix}|${stringifyDeclarations(rule.declarations)}`;
    const group = groups.get(key);
    if (group) group.push(rule);
    else groups.set(key, [rule]);
  }

  // Merge conditions with OR for each group
  const merged: ComputedRule[] = [];

  for (const [, groupRules] of groups) {
    if (groupRules.length === 1) {
      merged.push(groupRules[0]);
    } else {
      // Merge conditions with OR
      const mergedCondition = simplifyCondition(
        or(...groupRules.map((r) => r.condition)),
      );
      // Take the lowest order so a merged group carrying a fallback's value
      // keeps the fallback's early cascade position.
      let order = groupRules[0].order;
      for (const r of groupRules) if (r.order < order) order = r.order;
      merged.push({
        condition: mergedCondition,
        declarations: groupRules[0].declarations,
        selectorSuffix: groupRules[0].selectorSuffix,
        order,
        floors: Math.max(...groupRules.map((r) => r.floors)),
      });
    }
  }

  return merged;
}

/** The simple selectors of a compound one: `[a]:not(b)` gives two. */
function splitCompound(compound: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;

  for (let i = 0; i < compound.length; i++) {
    const char = compound[i];
    if (!depth && i > start && /[\s:[.#]/.test(char)) {
      parts.push(compound.slice(start, i));
      start = i;
    }
    if (char === '(' || char === '[') depth++;
    if (char === ')' || char === ']') depth--;
    i = skipSelectorLiteral(compound, i);
  }

  return [...parts, compound.slice(start)];
}

/** What matches only next to `:host`, not inside of `:host()`. */
const NEXT_TO_HOST = /:(has\(|host)/;

/**
 * States of a host, each with a `:host` of its own. `:has()` works only next to
 * `:host`, where it looks into the shadow tree, and the rest only inside of it.
 */
function hostStates(compound: string): string {
  return splitCompound(compound)
    .map((part) => {
      if (part.startsWith(':host')) return part;
      if (part.startsWith(':has(')) return `:host${part}`;
      const group = /^:(?:is|not|where)\(/.exec(part)?.[0];
      if (!group || !NEXT_TO_HOST.test(part)) return `:host(${part})`;

      const args = splitSelectorsSafely(part.slice(group.length, -1));
      return `${group}${args.map(hostStates).join(', ')})`;
    })
    .join('');
}

/**
 * `:host` or `:host([a])` with the states at the start of `part`. A host
 * matches only as `:host([disabled])`, never as `:host[disabled]`.
 */
function joinHost(base: string, part: string): string {
  const parts = splitCompound(part);
  let states = '';
  while (parts[0]?.startsWith(':where(')) states += parts.shift();

  if (NEXT_TO_HOST.test(states)) {
    base += `:where(${hostStates(states)})`;
  } else if (states) {
    base = `${base.endsWith(')') ? base.slice(0, -1) : `${base}(`}${states})`;
  }
  return base + parts.join('');
}

/**
 * Build selector fragment from a variant (without className prefix).
 *
 * With `pseudoElementRoot`, the root is a pseudo-element (`.card::before`):
 * its ancestor context goes first and its own states after the point
 * `pseudoElementAt`, where `renderStyles` puts the base's pseudo-element.
 * Giving `.card` + `:where(.dark *)` + `::before` + `:where(:hover)`.
 */
function buildSelectorFromVariant(
  variant: SelectorVariant,
  selectorSuffix: string,
  pseudoElementRoot: boolean,
): { selector: string; pseudoElementAt: number } {
  // Root-element state segment: flat modifiers/pseudos + :is()/:not()
  // groups, all attaching to the root element. Combine into a single
  // `:where(...)` so the whole segment carries zero specificity (the
  // doubled class is the only anchor). See `wrapWhere`.
  let rootSegment = branchToCSS([
    ...variant.modifierConditions,
    ...variant.pseudoConditions,
  ]);
  for (const group of variant.selectorGroups) {
    rootSegment += selectorGroupToCSS(group);
  }

  // Parent selectors (before sub-element suffix). parentGroupsToCSS
  // already wraps each group in :where() so ancestor state adds no
  // specificity.
  const parents =
    variant.parentGroups.length > 0
      ? parentGroupsToCSS(variant.parentGroups)
      : '';

  const pseudoElementAt = pseudoElementRoot ? parents.length : 0;
  let selector = pseudoElementRoot
    ? parents + wrapWhere(rootSegment)
    : wrapWhere(rootSegment) + parents;

  selector += selectorSuffix;

  // Sub-element (own) state segment: wrapped in its own separate
  // `:where(...)` so the sub-element's own structural specificity
  // ([data-element="X"]) is preserved while its states are zeroed. When the
  // suffix ends in a pseudo-element, these are the pseudo-element's own
  // states and belong after it, as here.
  const ownOptimized = optimizeGroups(variant.ownGroups);
  let ownSegment = '';
  for (const group of ownOptimized) {
    ownSegment += selectorGroupToCSS(group);
  }
  selector += wrapWhere(ownSegment);

  return { selector, pseudoElementAt };
}

/**
 * Materialize a computed rule to final CSS format
 *
 * Returns an array because OR conditions may generate multiple CSS rules
 * (when different branches have different at-rules)
 */
function materializeComputedRule(
  rule: ComputedRule,
  pseudoElementRoot: boolean,
): CSSRule[] {
  const components = conditionToCSS(rule.condition);

  if (components.isImpossible || components.variants.length === 0) {
    return [];
  }

  const declarations = Object.entries(rule.declarations)
    .map(([prop, value]) =>
      Array.isArray(value)
        ? value.map((v) => `${prop}: ${v};`).join(' ')
        : `${prop}: ${value};`,
    )
    .join(' ');

  // Group variants by their at-rules + startingStyle (variants with same context can be combined with commas)
  const byAtRules = new Map<
    string,
    {
      variants: SelectorVariant[];
      atRules: string[];
      rootPrefix?: string;
      rootState?: string;
      startingStyle?: boolean;
    }
  >();

  for (const variant of components.variants) {
    const atRules = buildAtRulesFromVariant(variant);
    const startingStyle = variant.startingStyle;
    const rootState = rootGroupsToStateCSS(variant.rootGroups);
    const rootPrefix =
      rootState === undefined ? undefined : rootStateToPrefix(rootState);
    const key =
      atRules.sort().join('|||') +
      '###' +
      (rootPrefix || '') +
      '###' +
      (startingStyle ? '1' : '0');

    const group = byAtRules.get(key);
    if (group) {
      group.variants.push(variant);
    } else {
      byAtRules.set(key, {
        variants: [variant],
        atRules,
        rootPrefix,
        rootState,
        startingStyle: startingStyle || undefined,
      });
    }
  }

  // Generate one CSSRule per at-rules group
  const rules: CSSRule[] = [];
  for (const [, group] of byAtRules) {
    // Merge variants that differ only in flat modifier/pseudo conditions
    // into :is() groups before building selector strings
    const mergedVariants = mergeVariantsIntoSelectorGroups(group.variants);

    // Build selector fragments for each variant (will be joined with className later)
    const built = mergedVariants.map((v) =>
      buildSelectorFromVariant(v, rule.selectorSuffix, pseudoElementRoot),
    );

    // Store as array if multiple, string if single
    const selector =
      built.length === 1 ? built[0].selector : built.map((b) => b.selector);

    const cssRule: CSSRule = {
      selector,
      declarations,
      order: rule.order + (group.startingStyle ? STARTING_ORDER : 0),
    };

    if (pseudoElementRoot) {
      cssRule.pseudoElementAt = built.map((b) => b.pseudoElementAt);
    }

    if (group.atRules.length > 0) {
      cssRule.atRules = group.atRules;
    }

    if (group.rootPrefix) {
      cssRule.rootPrefix = group.rootPrefix;
      cssRule.rootState = group.rootState;
    }

    if (group.startingStyle) {
      cssRule.startingStyle = true;
    }

    rules.push(cssRule);
  }

  return rules;
}

// ============================================================================
// StyleResult merging (group by selector + at-rules)
// ============================================================================

/**
 * Merge StyleResult entries that share the same selector and at-rules,
 * concatenating their declarations into a single rule.
 *
 * This reduces CSS output size when many style keys (e.g. design tokens)
 * resolve to the same selector/state combination.
 */
function mergeStyleResults(results: StyleResult[]): StyleResult[] {
  if (results.length <= 1) return results;

  const groups = new Map<string, StyleResult>();

  for (const result of results) {
    const atKey = result.atRules?.join('|') ?? '';
    const key = `${atKey}||${result.selector}||${result.startingStyle ? '1' : '0'}||${result.layer ?? ''}`;

    const existing = groups.get(key);
    if (existing) {
      existing.declarations = existing.declarations
        ? `${existing.declarations} ${result.declarations}`
        : result.declarations;
    } else {
      groups.set(key, { ...result });
    }
  }

  return Array.from(groups.values());
}

// ============================================================================
// Public API: renderStyles
// ============================================================================

/**
 * Options for renderStyles when using direct selector mode.
 */
export interface RenderStylesOptions {
  /**
   * Whether to double the class selector for increased specificity.
   * When true, `.myClass` becomes `.myClass.myClass` for higher specificity.
   *
   * @default false - User-provided selectors are not doubled.
   *
   * Note: This only applies when a classNameOrSelector is provided.
   * When renderStyles returns RenderResult with needsClassName=true,
   * the injector handles doubling automatically.
   */
  doubleSelector?: boolean;
}

/**
 * Render styles to CSS rules.
 *
 * When called without classNameOrSelector, returns RenderResult with needsClassName=true.
 * When called with a selector/className string, returns StyleResult[] for direct injection.
 */
export function renderStyles(
  styles?: Styles,
  classNameOrSelector?: undefined,
  options?: undefined,
  pipelineCacheKey?: string,
): RenderResult;
export function renderStyles(
  styles: Styles | undefined,
  classNameOrSelector: string,
  options?: RenderStylesOptions,
): StyleResult[];
export function renderStyles(
  styles?: Styles,
  classNameOrSelector?: string,
  options?: RenderStylesOptions,
  pipelineCacheKey?: string,
): RenderResult | StyleResult[] {
  // Check if we have a direct selector/className
  const directSelector = !!classNameOrSelector;

  // Check cache first when a pre-computed key is available.
  // This allows callers to skip building the styles object on cache hit.
  let rules: CSSRule[] | undefined;
  if (pipelineCacheKey) {
    rules = pipelineCache.get(pipelineCacheKey);
  }

  if (!rules && !styles) {
    return directSelector ? [] : { rules: [] };
  }

  // Use pre-computed cache key when available (from chunk path),
  // falling back to stringifyStyles for direct renderStyles() calls
  const cacheKey = pipelineCacheKey || stringifyStyles(styles!);
  const rulesFor = (pseudoElementRoot: boolean): CSSRule[] => {
    const key = pseudoElementRoot ? `${cacheKey}\0::` : cacheKey;
    let cached = pipelineCache.get(key);
    if (!cached) {
      // styles is guaranteed non-null here: early return above handles (!rules && !styles)
      const parserContext = createStateParserContext(styles!);
      cached = runPipeline(styles!, parserContext, pseudoElementRoot);
      pipelineCache.set(key, cached);
    }
    return cached;
  };

  // Direct selector/className mode: return StyleResult[] directly
  if (directSelector) {
    const shouldDouble = options?.doubleSelector ?? false;

    // Every item of a selector list gets the states and sub-elements, not
    // just the last one a plain suffix would land on.
    const items = splitSelectorsSafely(classNameOrSelector);
    const bases = (items.length > 0 ? items : [classNameOrSelector]).map(
      (base) => {
        // `rootAt`, when set, is never past the pseudo-element.
        const at = pseudoElementIndex(base);
        return {
          head: base.slice(0, at),
          pseudoElement: base.slice(at),
          rootAt: rootStateIndex(base),
          isHost:
            base.startsWith(':host') &&
            splitCompound(base).every((item) => /^:host(\(.*\))?$/.test(item)),
        };
      },
    );

    const toResults = (
      groupRules: CSSRule[],
      group: typeof bases,
    ): StyleResult[] =>
      groupRules.map((rule): StyleResult => {
        // Handle selector as array (OR conditions) or string
        const selectorParts = Array.isArray(rule.selector)
          ? rule.selector
          : rule.selector
            ? [rule.selector]
            : [''];

        const finalSelector = selectorParts
          .flatMap((part, index) =>
            group.map(({ head, pseudoElement, rootAt, isHost }) => {
              // A selector that is itself the root takes root states directly:
              // as an ancestor prefix they would ask for a root inside the root.
              const joinsRoot = rule.rootState !== undefined && rootAt !== -1;
              const base = joinsRoot
                ? `${head.slice(0, rootAt)}${wrapWhere(rule.rootState!)}${head.slice(rootAt)}`
                : head;
              // Ancestor context before the base's pseudo-element, its own
              // states and the selector suffix after it.
              const at = rule.pseudoElementAt?.[index] ?? 0;
              let sel = pseudoElement
                ? `${base}${part.slice(0, at)}${pseudoElement}${part.slice(at)}`
                : isHost
                  ? joinHost(base, part)
                  : `${base}${part}`;

              // Double class selector for increased specificity if requested
              // This is used when the caller explicitly wants higher specificity
              if (shouldDouble && sel.startsWith('.')) {
                const classMatch = sel.match(/^\.[a-zA-Z_-][a-zA-Z0-9_-]*/);
                if (classMatch) {
                  const baseClass = classMatch[0];
                  sel = baseClass + sel;
                }
              }

              // Handle root prefix for this selector
              if (rule.rootPrefix && !joinsRoot) {
                sel = `${rule.rootPrefix} ${sel}`;
              }

              return sel;
            }),
          )
          .join(', ');

        const result: StyleResult = {
          selector: finalSelector,
          declarations: rule.declarations,
        };

        if (rule.atRules && rule.atRules.length > 0) {
          result.atRules = rule.atRules;
        }

        if (rule.startingStyle) {
          result.startingStyle = true;
        }

        if (rule.layer) {
          result.layer = rule.layer;
        }

        return result;
      });

    // A base that ends in a pseudo-element (`.card::before`) renders
    // separately: its root states describe the pseudo-element.
    const plain = bases.filter((base) => !base.pseudoElement);
    const pseudo = bases.filter((base) => base.pseudoElement);
    return mergeStyleResults([
      ...(plain.length > 0 ? toResults(rulesFor(false), plain) : []),
      ...(pseudo.length > 0 ? toResults(rulesFor(true), pseudo) : []),
    ]);
  }

  rules ??= rulesFor(false);

  // No className mode: return RenderResult with needsClassName flag
  // Normalize selector to string (join array with placeholder that injector will handle)
  const results = rules.map((r): StyleResult => ({
    selector: Array.isArray(r.selector) ? r.selector.join('|||') : r.selector,
    declarations: r.declarations,
    atRules: r.atRules,
    needsClassName: true,
    rootPrefix: r.rootPrefix,
    startingStyle: r.startingStyle,
  }));

  if (layeredRules.has(rules)) {
    for (let i = 0; i < rules.length; i++) {
      if (rules[i].layer) results[i].layer = rules[i].layer;
    }
  }

  return { rules: results };
}

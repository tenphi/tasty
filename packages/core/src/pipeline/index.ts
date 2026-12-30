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
import {
  isLostInherit,
  isStateMap,
  readWholeStateMap,
} from '../utils/read-state-map';
import {
  pseudoElementIndex,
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
import { checkInDevBuild } from '../utils/warnings';

import type { ConditionNode } from './conditions';
import { and, getConditionUniqueId, or, trueCondition } from './conditions';
import type { ExclusiveStyleEntry } from './exclusive';
import {
  addUnsetRemainder,
  buildExclusiveConditions,
  expandExclusiveOrs,
  expandOrConditions,
  extractCompoundStates,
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
import {
  getNestedSelectors,
  isIgnoredKey,
  warnAtKey,
  warnElementKey,
  warnSelectorKey,
  warnSubElement,
} from './sub-element-selector';
import { emitWarning } from './warnings';

/** Any uppercase letter — a CSS property name should never contain one. */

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
  // Skip the keys with `@`, which are no styles: at-rules such as @keyframes
  // (processed separately), and state aliases.
  const selectorKeys: string[] = [];
  const styleKeys: string[] = [];
  for (const key of keys) {
    if (isSelector(key)) {
      selectorKeys.push(key);
      continue;
    }
    if (key.startsWith('@')) {
      warnAtKey(key, styles[key]);
      continue;
    }

    // Recipes are applied before the pipeline. One that is still here has no
    // styles, and is no property of CSS.
    if (key === 'recipe') {
      checkInDevBuild(() => {
        if (!styles.recipe || styles.recipe === 'none') return;
        emitWarning(
          'RECIPE_NOT_APPLIED',
          `Recipe "${styles.recipe}" is not applied. ` +
            `Define it in configure({ recipes: { … } }). ` +
            `renderStyles() applies none: give it resolveRecipes(styles). ` +
            `In configure({ globalStyles }), write its styles instead.`,
        );
      });
      continue;
    }

    // A key such as `:hover` or `> a` would go to the handler of plain CSS
    // properties, and print broken CSS.
    if (isIgnoredKey(key)) {
      if (styles[key]) warnSelectorKey(key, parserContext.isSubElement);
      continue;
    }
    warnElementKey(key, styles[key]);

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
    const nestedStyles = dropEmptyValue(key, styles[key]) as Styles;
    warnSubElement(key, nestedStyles);
    if (!nestedStyles || typeof nestedStyles !== 'object') continue;

    // Get all selectors (handles comma-separated patterns)
    const suffixes = getNestedSelectors(
      key,
      nestedStyles,
      parserContext.isSubElement,
    );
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
      const cssRules = materializeComputedRule(
        rule,
        selectorSuffix.length,
        pseudoElementRoot,
      );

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

    if (isStateMap(value)) {
      const valueMap = readWholeStateMap(
        value as Record<string, StyleValue>,
        styleName,
      );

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
    if (stateKey === DEFAULT_STATE || stateKey === FLOOR_STATE) continue;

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
        checkInDevBuild(() => {
          if (!/^(?!--).*[A-Z]/.test(prop)) return;
          // Custom properties are case-sensitive, hence the `--` exemption. Not
          // auto-corrected: silently rewriting a name is worse than a warning,
          // and no type can catch a non-literal return.
          emitWarning(
            'HANDLER_CAMEL_CASE_KEY',
            `A style handler returned "${prop}". CSS property names must be ` +
              `kebab-case ("${toSnakeCase(prop)}"). The declaration was ` +
              `emitted verbatim and the browser will ignore it.`,
          );
        });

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
        if (val !== undefined && !isLostInherit(val, name)) {
          const others = queueByInput.get(name);
          if (others) others.push(queued);
          else queueByInput.set(name, [queued]);

          styleMap[name] = dropEmptyValue(
            name,
            val as StyleValue | StyleValueStateMap,
          );
          if (isStateMap(val)) queued.stateMaps++;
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
      if (entry.floor && entry.value !== false) floored.add(entry.styleKey);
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

    // A state with no value (`false`) leaves its style to the `__` floor. The
    // floor's own combination covers these states with the floor's value, where
    // this one would hand the handler an empty style to reset.
    if (
      combo.some(
        (entry) => entry.value === false && floored.has(entry.styleKey),
      )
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
 *
 * The first `elementEnd` characters of `selectorSuffix` select the element that
 * has the styles. The `$` of a style handler is after them, such as the children
 * that `gap` spaces: they are not what `@own()` is about.
 */
function buildSelectorFromVariant(
  variant: SelectorVariant,
  selectorSuffix: string,
  elementEnd: number,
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

  selector += selectorSuffix.slice(0, elementEnd);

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
  selector += wrapWhere(ownSegment) + selectorSuffix.slice(elementEnd);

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
  elementEnd: number,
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
      buildSelectorFromVariant(
        v,
        rule.selectorSuffix,
        elementEnd,
        pseudoElementRoot,
      ),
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
        const at = pseudoElementIndex(base);
        return {
          head: base.slice(0, at),
          pseudoElement: base.slice(at),
          // Tags and classes, such as `body` or `.card`: below the root.
          isBelowRoot: /^(?!html\b)[\w.-]+$/i.test(base.slice(0, at)),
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
            group.map(({ head, pseudoElement, isBelowRoot, isHost }) => {
              const { rootState } = rule;
              let base = head;
              if (rootState !== undefined && !isBelowRoot) {
                // The root can be any part of `html .card` or `.dark .card`, so
                // the state is a test of its own, not an ancestor in front.
                base += wrapWhere(
                  head === ':root'
                    ? rootState
                    : `:root${rootState}, :root${rootState} *`,
                );
              }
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
              if (rule.rootPrefix && isBelowRoot) {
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

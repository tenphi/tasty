/**
 * State Key Parser
 *
 * Turns state notation strings (like 'hovered & !disabled', '@media(w < 768px)')
 * into ConditionNode trees for processing in the pipeline. The notation itself
 * is read by `src/parser/state-key.ts`, which the ESLint plugin shares.
 */

import { Lru } from '../parser/lru';
import type { StateReader, StateToken } from '../parser/state-key';
import {
  MAX_XOR_OPERANDS,
  expandDimensionShorthands,
  readContainerArgument,
  readParentArgument,
  readStateExpression,
  stateArgument,
  stateType,
  tokenizeStateKey,
} from '../parser/state-key';
import type { StateParserContext } from '../states';
import { expandQueryUnits, resolvePredefinedState } from '../states';
import { camelToKebab } from '../utils/case-converter';
import { isDevEnv } from '../utils/is-dev-env';
import { transformSelectorContent } from '../utils/selector-transform';

import type { ConditionNode, NumericBound } from './conditions';
import { emitWarning } from './warnings';
import {
  and,
  createContainerDimensionCondition,
  createContainerRawCondition,
  createContainerStyleCondition,
  createMediaDimensionCondition,
  createMediaFeatureCondition,
  createMediaTypeCondition,
  createModifierCondition,
  createOwnCondition,
  createParentCondition,
  createPseudoCondition,
  createRootCondition,
  createStartingCondition,
  createSupportsCondition,
  falseCondition,
  not,
  or,
  trueCondition,
} from './conditions';

// ============================================================================
// Types
// ============================================================================

export interface ParseStateKeyOptions {
  context?: StateParserContext;
  isSubElement?: boolean;
}

// ============================================================================
// Caching
// ============================================================================

// Cache for parsed state keys (key -> ConditionNode)
const parseCache = new Lru<string, ConditionNode>(5000);

// Aliases being resolved right now, scope-prefixed ('l@x' / 'g@x'), to stop
// a circular alias before it overflows the stack.
const resolvingAliases: string[] = [];

const NO_LOCAL_STATES: Record<string, string> = {};

function toGlobalScope(options: ParseStateKeyOptions): ParseStateKeyOptions {
  const ctx = options.context!;
  if (ctx.localPredefinedStates === NO_LOCAL_STATES) return options;
  return {
    ...options,
    context: { ...ctx, localPredefinedStates: NO_LOCAL_STATES },
  };
}

// ============================================================================
// Internal-pseudo Detection
// ============================================================================

/**
 * Chrome-internal pseudo-classes (e.g. `:-internal-autofill-selected`,
 * `:-internal-autofill-previewed`) cannot be targeted from user CSS and
 * may invalidate the surrounding rule in Safari even when wrapped in
 * forgiving `:is(...)`. The regex matches both bare uses and references
 * inside enhanced pseudo arguments like `:is(:-webkit-autofill,
 * :-internal-autofill-selected)`.
 */
const INTERNAL_PSEUDO_PATTERN = /:-internal-[a-z0-9-]+/g;

// ============================================================================
// Building Conditions
// ============================================================================

/** A key that is one modifier name, which needs no parsing. */
const SIMPLE_MODIFIER_PATTERN = /^[a-z][a-z0-9-]*$/i;

/** Quote at most `max` characters of `text` in a warning. */
function excerpt(text: string, max = 60): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Remove the quotes around a value: `size="large"` is `size=large`. */
function unquote(value: string): string {
  const quote = value[0];
  return (quote === '"' || quote === "'") && value.endsWith(quote)
    ? value.slice(1, -1)
    : value;
}

/** Expand `w` to `width`, and Tasty's units, in a media or container query. */
function expandQuery(condition: string): string {
  return expandQueryUnits(expandDimensionShorthands(condition));
}

interface DimensionBounds {
  dimension?: string;
  lowerBound?: NumericBound;
  upperBound?: NumericBound;
}

/**
 * Read a query of a size: `width < 768px`, `768px > width` or
 * `600px <= width < 1200px`. Any other query has no `dimension`.
 */
function parseDimensionCondition(condition: string): DimensionBounds {
  const range = condition.match(
    /^(.+?)\s*(<=?)\s*(width|height|inline-size|block-size)\s*(<=?)\s*(.+)$/,
  );
  if (range) {
    const [, lower, lowerOperator, dimension, upperOperator, upper] = range;
    return {
      dimension,
      lowerBound: createBound(lower, lowerOperator),
      upperBound: createBound(upper, upperOperator),
    };
  }

  const simple = condition.match(
    /^(width|height|inline-size|block-size)\s*([<>]=?|=)\s*(.+)$/,
  );
  if (simple) {
    const [, dimension, operator, value] = simple;
    const bound = createBound(value, operator);
    return {
      dimension,
      lowerBound: operator[0] === '<' ? undefined : bound,
      upperBound: operator[0] === '>' ? undefined : bound,
    };
  }

  const reversed = condition.match(
    /^(.+?)\s*([<>]=?)\s*(width|height|inline-size|block-size)$/,
  );
  if (reversed) {
    const [, value, operator, dimension] = reversed;
    const bound = createBound(value, operator);
    return operator[0] === '<'
      ? { dimension, lowerBound: bound }
      : { dimension, upperBound: bound };
  }

  return {};
}

function createBound(source: string, operator: string): NumericBound {
  const value = source.trim();
  return {
    value,
    valueNumeric: parseNumericValue(value),
    inclusive: operator.endsWith('='),
  };
}

/**
 * Builds the condition of a state expression. Text it cannot read is skipped
 * and described in `problems`.
 */
class ConditionReader implements StateReader<ConditionNode> {
  constructor(
    private readonly options: ParseStateKeyOptions,
    private readonly problems: string[],
    private readonly scope: 'state' | 'parent' = 'state',
  ) {}

  read(source: string): ConditionNode {
    let unread = '';
    const tokens = tokenizeStateKey(source, (char) => (unread += char));
    if (unread) this.problems.push(`cannot read "${excerpt(unread)}"`);

    return tokens.length > 0
      ? readStateExpression(tokens, this)
      : trueCondition();
  }

  readonly and = and;
  readonly or = or;
  readonly not = not;

  xor(
    left: ConditionNode,
    right: ConditionNode,
    operands: number,
  ): ConditionNode {
    if (operands > MAX_XOR_OPERANDS) {
      emitWarning(
        'XOR_CHAIN_TOO_LONG',
        `XOR chain with ${operands} operands produces ${Math.pow(2, operands - 1)} OR branches. ` +
          `Consider breaking into smaller expressions to avoid exponential growth.`,
      );
    }

    // XOR: (A & !B) | (!A & B)
    return or(and(left, not(right)), and(not(left), right));
  }

  /** A missing operand (`a &`, `()`) reads as TRUE, leaving the rest intact. */
  missing(next?: StateToken): ConditionNode {
    this.problems.push(
      next
        ? `missing a state before "${next.value}"`
        : 'missing a state at the end',
    );
    return trueCondition();
  }

  unclosed(): void {
    // `(a` reads as `(a)`.
  }

  unexpected(rest: StateToken[]): void {
    const text = rest.map((token) => token.value).join(' ');
    this.problems.push(`unexpected "${excerpt(text)}"`);
  }

  state({ value }: StateToken): ConditionNode {
    switch (stateType(value)) {
      case '@starting':
        return createStartingCondition(false, value);

      case '@media:':
        return createMediaTypeCondition(
          value.slice('@media:'.length) as
            'print' | 'screen' | 'all' | 'speech',
          false,
          value,
        );

      case '@media(':
        return this.parseMediaQuery(value);
      case '@supports(':
        return this.parseSupportsQuery(value);
      case '@root(':
        return this.parseInnerCondition(value, createRootCondition);
      case '@parent(':
        return this.parseParentState(value);
      case '@own(':
        return this.parseInnerCondition(value, createOwnCondition);
      case '@(':
        return this.parseContainerQuery(value);
      case '@alias':
        return this.parsePredefinedState(value);
      case ':':
      case '.':
        return this.parseSelector(value);
      case '[':
        return this.parseAttribute(value);
      case 'key=':
        return this.parseValueModifier(value);

      default:
        // Inside @parent(), a bare Group is shorthand for element=Group.
        if (this.scope === 'parent' && /^[A-Z]/.test(value)) {
          return createModifierCondition(
            'data-element',
            value,
            '=',
            false,
            value,
          );
        }

        // Boolean modifier (e.g., hovered, disabled)
        return createBooleanModifier(value);
    }
  }

  /**
   * Parse a pseudo-class or a .class. In :is(), :has(), :not() and :where(),
   * capitalized words become [data-element="..."] selectors, a trailing
   * combinator gets a `*`, and :not(X) becomes a negated :is(X) for
   * deduplication.
   */
  private parseSelector(raw: string): ConditionNode {
    const fn = /^:(is|has|not|where)\(/.exec(raw)?.[1];
    if (!fn) return createPseudoCondition(raw, false, raw);

    // Auto-complete trailing combinator: :has(Icon >) → :has(... > *)
    const content = transformSelectorContent(stateArgument(raw)).replace(
      /([>+~])\s*$/,
      '$1 *',
    );

    return fn === 'not'
      ? createPseudoCondition(`:is(${content})`, true, raw)
      : createPseudoCondition(`:${fn}(${content})`, false, raw);
  }

  /**
   * Parse an attribute selector (e.g., [disabled], [data-state="active"]).
   *
   * Single, simple attribute selectors become structured modifiers so the
   * pipeline can reason about their mutual exclusivity (same attribute,
   * different value can never match at once). Complex forms (~=, |=, case
   * flags, namespaces, multiple attrs, combinators) stay opaque pseudos.
   */
  private parseAttribute(raw: string): ConditionNode {
    const match =
      /^\[\s*([a-zA-Z_][\w-]*)\s*(?:(=|\^=|\$=|\*=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+)))?\s*\]$/.exec(
        raw,
      );
    if (!match) return createPseudoCondition(raw, false, raw);

    const [, attribute, operator, dq, sq, bare] = match;
    // Without an operator it is a boolean attribute: [data-disabled]
    return createModifierCondition(
      attribute,
      operator === undefined ? undefined : (dq ?? sq ?? bare),
      (operator ?? '=') as '=' | '^=' | '$=' | '*=',
      false,
      raw,
    );
  }

  /**
   * Parse @media(...) query
   */
  private parseMediaQuery(raw: string): ConditionNode {
    const content = stateArgument(raw);
    if (!content.trim()) {
      this.problems.push(`empty "${raw}"`);
      return trueCondition();
    }

    const condition = expandQuery(content);

    if (!/[<>=]/.test(condition)) {
      // A feature with a value, @media(prefers-contrast: high), or without one,
      // @media(prefers-reduced-motion)
      const colon = condition.indexOf(':');
      return createMediaFeatureCondition(
        (colon === -1 ? condition : condition.slice(0, colon)).trim(),
        colon === -1 ? undefined : condition.slice(colon + 1).trim(),
        false,
        raw,
      );
    }

    // Dimension query - parse bounds
    const { dimension, lowerBound, upperBound } =
      parseDimensionCondition(condition);

    if (!dimension) {
      // Range over another feature: @media(resolution >= 2x),
      // @media(aspect-ratio > 16/9). Passed through as written.
      return createMediaFeatureCondition(
        condition.trim(),
        undefined,
        false,
        raw,
      );
    }

    return createMediaDimensionCondition(
      dimension as 'width' | 'height',
      lowerBound,
      upperBound,
      false,
      raw,
    );
  }

  /** Parse the states inside @root(...) or @own(...) */
  private parseInnerCondition(
    raw: string,
    create: typeof createRootCondition | typeof createOwnCondition,
  ): ConditionNode {
    const content = stateArgument(raw);
    if (!content.trim()) return trueCondition();
    return create(parseStateKey(content, this.options), false, raw);
  }

  /**
   * Parse @parent(...) state
   *
   * Syntax:
   *   @parent(hovered)      → :where([data-hovered] *)
   *   @parent(theme=dark)   → :where([data-theme="dark"] *)
   *   @parent(Group, >)     → :where([data-element="Group"] > *)  (direct parent)
   *   @parent(.my-class)    → :where(.my-class *)
   */
  private parseParentState(raw: string): ConditionNode {
    const { condition, direct } = readParentArgument(stateArgument(raw));
    if (!condition) return trueCondition();

    // Cache the enclosing key only. The same text outside @parent() can
    // describe a boolean modifier instead of an element.
    const inner = new ConditionReader(this.options, this.problems, 'parent');
    return createParentCondition(inner.read(condition), direct, false, raw);
  }

  /**
   * Parse @supports(...) query
   *
   * Syntax:
   *   @supports(display: grid)     → @supports (display: grid)
   *   @supports($, :has(*))        → @supports selector(:has(*))
   */
  private parseSupportsQuery(raw: string): ConditionNode {
    const content = stateArgument(raw);
    if (!content.trim()) {
      return trueCondition();
    }

    // Check for selector syntax: @supports($, :has(*))
    if (content.startsWith('$,')) {
      const selector = content.slice(2).trim(); // Remove '$,' prefix
      return createSupportsCondition('selector', selector, false, raw);
    }

    // Feature syntax: @supports(display: grid)
    return createSupportsCondition('feature', content, false, raw);
  }

  /**
   * Parse @(...) container query
   */
  private parseContainerQuery(raw: string): ConditionNode {
    const content = stateArgument(raw);
    if (!content.trim()) {
      return trueCondition();
    }

    const {
      name: containerName,
      condition,
      query,
    } = readContainerArgument(content);

    // Style query shorthand: @($variant=primary)
    if (query === 'style') {
      const [property, ...value] = condition.slice(1).split('=');
      return createContainerStyleCondition(
        // Without a value, it checks that the property exists: @($variant)
        value.length > 0 ? property.trim() : property,
        value.length > 0 ? unquote(value.join('=').trim()) : undefined,
        containerName,
        false,
        raw,
      );
    }

    // Function-like syntax: scroll-state(...), style(...), etc.
    // Passes the condition through to CSS verbatim.
    if (query === 'function') {
      return createContainerRawCondition(condition, containerName, false, raw);
    }

    // Dimension query
    const expandedCondition = expandQuery(condition);

    const { dimension, lowerBound, upperBound } =
      parseDimensionCondition(expandedCondition);

    if (!dimension) {
      // Another size feature: @(aspect-ratio > 1), @(orientation: portrait).
      // Passed through as written.
      return createContainerRawCondition(
        `(${expandedCondition.trim()})`,
        containerName,
        false,
        raw,
      );
    }

    return createContainerDimensionCondition(
      dimension as 'width' | 'height',
      lowerBound,
      upperBound,
      containerName,
      false,
      raw,
    );
  }

  /**
   * Parse predefined state (@mobile, @dark, etc.)
   */
  private parsePredefinedState(raw: string): ConditionNode {
    const ctx = this.options.context;
    if (!ctx) {
      // No context - can't resolve predefined states
      return createPseudoCondition(raw, false, raw);
    }

    const resolved = resolvePredefinedState(raw, ctx);
    if (!resolved) {
      // Undefined predefined state - treat as modifier
      return createBooleanModifier(raw, raw.slice(1));
    }

    // An alias may reference other aliases. A local alias resolves against
    // the local scope (falling back to global); a global alias resolves
    // against global aliases only, so it means the same in every component
    // and a local override never leaks into it.
    const isLocal = !!ctx.localPredefinedStates[raw];
    const scopedName = (isLocal ? 'l' : 'g') + raw;

    if (resolvingAliases.includes(scopedName)) {
      const chain = [...resolvingAliases, scopedName]
        .slice(resolvingAliases.indexOf(scopedName))
        .map((name) => name.slice(1));
      emitWarning(
        'CIRCULAR_STATE_ALIAS',
        `State alias '${raw}' is circular: ${chain.join(' → ')}. It never matches.`,
      );
      return falseCondition();
    }

    resolvingAliases.push(scopedName);
    try {
      return parseStateKey(
        resolved,
        isLocal ? this.options : toGlobalScope(this.options),
      );
    } finally {
      resolvingAliases.pop();
    }
  }

  /**
   * Parse value modifier (e.g., theme=danger, size^=sm)
   */
  private parseValueModifier(raw: string): ConditionNode {
    // Match operators: =, ^=, $=, *=
    const match = raw.match(/^([a-z][a-z0-9-]*)(\^=|\$=|\*=|=)(.+)$/i);
    if (!match) return createBooleanModifier(raw);

    const [, key, operator, value] = match;
    return createModifierCondition(
      `data-${camelToKebab(key)}`,
      unquote(value),
      operator as '=' | '^=' | '$=' | '*=',
      false,
      raw,
    );
  }
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Parse a numeric value from a CSS value string
 */
function parseNumericValue(value: string): number | null {
  const match = value.match(/^(\d+(?:\.\d+)?)(px|em|rem|vh|vw|%)?$/);
  if (match) {
    return parseFloat(match[1]);
  }
  return null;
}

function createBooleanModifier(raw: string, name = raw): ConditionNode {
  return createModifierCondition(
    `data-${camelToKebab(name)}`,
    undefined,
    '=',
    false,
    raw,
  );
}

// ============================================================================
// Main Export
// ============================================================================

/**
 * Parse a state key string into a ConditionNode
 */
export function parseStateKey(
  stateKey: string,
  options: ParseStateKeyOptions = {},
): ConditionNode {
  // Handle empty/default state
  if (!stateKey) return trueCondition();

  const trimmed = stateKey.trim();
  if (!trimmed) return trueCondition();

  // Build cache key including local predefined states (they affect parsing)
  // Global predefined states are set once at initialization and don't change
  const ctx = options.context;
  const localStatesKey =
    ctx && Object.keys(ctx.localPredefinedStates).length > 0
      ? JSON.stringify(ctx.localPredefinedStates)
      : '';
  const cacheKey =
    trimmed + '\0' + (options.isSubElement ? '1' : '0') + '\0' + localStatesKey;

  // Check cache
  const cached = parseCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  // Warn about `:-internal-*` pseudo-classes. The cache miss above
  // means we only emit the warning the first time we encounter a
  // given key (subsequent identical keys reuse the cached result and
  // skip this scan). The regex catches both bare uses and references
  // inside `:is(...)` / `:has(...)` / `:not(...)` / `:where(...)`.
  //
  // Gated behind `isDevEnv()` because this is a developer-only aid.
  // `isDevEnv()` uses bracket notation on `process.env` to survive
  // tasty's own bundling and also returns `false` under `NODE_ENV=test`
  // / `NODE_ENV=production`, so the warning only fires in real dev.
  if (isDevEnv()) {
    INTERNAL_PSEUDO_PATTERN.lastIndex = 0;
    const internalMatches = trimmed.match(INTERNAL_PSEUDO_PATTERN);
    if (internalMatches && internalMatches.length > 0) {
      const unique = Array.from(new Set(internalMatches));
      emitWarning(
        'INTERNAL_PSEUDO_USED',
        `State key "${trimmed}" references internal pseudo-class${unique.length > 1 ? 'es' : ''} ${unique.map((p) => `\`${p}\``).join(', ')}. ` +
          `These are unmatchable from user CSS and can invalidate the surrounding rule in Safari (even inside \`:is(...)\`). ` +
          `Use \`:-webkit-autofill | :autofill\` instead for autofill states.`,
      );
    }
  }

  const problems: string[] = [];
  const result = SIMPLE_MODIFIER_PATTERN.test(trimmed)
    ? createBooleanModifier(trimmed)
    : new ConditionReader(options, problems).read(trimmed);

  // Reported once per key: later lookups hit the cache above.
  if (problems.length > 0) {
    emitWarning(
      'INVALID_STATE_KEY',
      `State key "${excerpt(trimmed)}" is not valid state notation: ${problems.join(', ')}. ` +
        `Tasty skips the parts it cannot read, so the key may apply in states you did not intend.`,
    );
  }

  // Cache result
  parseCache.set(cacheKey, result);

  return result;
}

/**
 * Clear the parse cache. Needed whenever global state aliases change, since
 * cached results do not key on them (tests, build-time configuration reset).
 */
export function clearParseCache(): void {
  parseCache.clear();
}

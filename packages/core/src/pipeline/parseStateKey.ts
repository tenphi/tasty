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
  RESERVED_ALIASES,
  isMisusedReservedState,
  isStateOperator,
  outlineOf,
  readParentArgument,
  readStateExpression,
  stateArgument,
  stateType,
  tokenizeStateKey,
} from '../parser/state-key';
import type { Query, QueryBound } from '../parser/state-query';
import {
  MEDIA_TYPES,
  describeQueryProblem,
  isLengthFeature,
  readStateQuery,
} from '../parser/state-query';
import type { StateParserContext } from '../states';
import { expandTastyUnits } from '../states';
import { camelToKebab } from '../utils/case-converter';
import {
  pseudoElementName,
  transformSelectorContent,
} from '../utils/selector-transform';
import { normalizeDslName } from '../utils/string';
import { parseStyle } from '../utils/styles';
import { checkInDevBuild } from '../utils/warnings';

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
}

// ============================================================================
// Caching
// ============================================================================

/**
 * A key as a condition. A key that Tasty can't read is the text of its problem,
 * which is empty in a production bundle.
 */
type ReadResult = ConditionNode | string;

const parseCache = new Lru<string, ReadResult>(5000);

// Aliases being resolved right now, scope-prefixed ('l@x' / 'g@x'), to stop
// a circular alias before it overflows the stack.
const resolvingAliases: string[] = [];

type MediaType = 'print' | 'screen' | 'all' | 'speech';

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
// Building Conditions
// ============================================================================

/** A key that is one modifier name, which needs no parsing. */
const SIMPLE_MODIFIER_PATTERN = /^(?!aria-|data-)[a-z][a-z0-9-]*$/i;

/** Quote at most 60 characters of `text` in a warning. */
function excerpt(text: string): string | undefined {
  return checkInDevBuild(() =>
    text.length > 60 ? `${text.slice(0, 60)}…` : text,
  );
}

/** Remove the quotes around a value: `size="large"` is `size=large`. */
function unquote(value: string): string {
  const quote = value[0];
  return (quote === '"' || quote === "'") && value.endsWith(quote)
    ? value.slice(1, -1)
    : value;
}

const DIMENSION = /^(?:width|height|inline-size|block-size)$/;

/** Tasty's units work only in lengths: in `resolution: 2x`, `x` is CSS. */
function expandValue(feature: string, value: string): string {
  return isLengthFeature(feature) ? expandTastyUnits(value) : value;
}

/** The value as `$name: value` in styles writes it. A quoted one is raw text. */
function toPropertyValue(value: string): string {
  const raw = unquote(value);
  return raw === value ? parseStyle(value).output : raw;
}

function queryToCSS(query: Query): string {
  switch (query.type) {
    case 'feature':
      return query.value === undefined
        ? query.name
        : `${query.name}: ${expandValue(query.name, query.value)}`;

    case 'range': {
      const { name, before, after } = query;
      return [
        before && `${expandValue(name, before.value)} ${before.operator}`,
        name,
        after && `${after.operator} ${expandValue(name, after.value)}`,
      ]
        .filter(Boolean)
        .join(' ');
    }

    case 'style': {
      const name = `--${normalizeDslName(query.name)}`;
      return query.value === undefined
        ? `style(${name})`
        : `style(${name}: ${toPropertyValue(query.value)})`;
    }

    case 'function':
    case 'declaration':
      return query.text;

    case 'selector':
      return `selector(${query.selector})`;

    case 'group': {
      const parts = query.parts.map((part) => `(${queryToCSS(part)})`);
      return query.join === 'not'
        ? `not ${parts[0]}`
        : parts.join(` ${query.join} `);
    }
  }
}

/** The lower and the upper bound of a range. `=` sets both. */
function readBounds(
  query: Query & { type: 'range' },
): [lower?: NumericBound, upper?: NumericBound] {
  const { name, before, after } = query;
  let lower: NumericBound | undefined;
  let upper: NumericBound | undefined;

  const add = (bound: QueryBound | undefined, lowerSign: string) => {
    if (!bound) return;
    const value = expandValue(name, bound.value);
    const result = {
      value,
      valueNumeric: parseNumericValue(value),
      inclusive: bound.operator.endsWith('='),
    };
    const sign = bound.operator[0];
    if (sign === lowerSign || sign === '=') lower = result;
    if (sign !== lowerSign) upper = result;
  };
  add(before, '<');
  add(after, '>');

  return [lower, upper];
}

/** Whether `@own()`, `@root()` and `@parent()` can contain a condition. */
function isOfElement(node: ConditionNode): boolean {
  return node.kind === 'compound'
    ? node.children.every(isOfElement)
    : node.kind !== 'state' ||
        node.type === 'modifier' ||
        node.type === 'pseudo';
}

/** What the text of a broken key alone tells about its problem. */
function describeText(
  source: string,
  tokens: StateToken[],
  unread: string,
): string | undefined {
  return checkInDevBuild(() => {
    if (isMisusedReservedState(source)) {
      return `"_" and "__" can't be combined with other states`;
    }
    const [unequal, name, value] =
      (unread.includes('=') &&
        /([\w-]+)\s*!=+\s*([\w-]+|"[^"]*"|'[^']*')/.exec(source)) ||
      [];
    if (unequal) {
      return `write "!${name}=${value}" instead of "${unequal}"`;
    }
    const doubled = /&&|\|\||==/.exec(outlineOf(source))?.[0];
    if (doubled) return `write "${doubled[0]}" instead of "${doubled}"`;

    const spaced =
      /(?:@(?:media|supports|root|parent|own)?|:(?:is|has|not|where))\s+\(/i.exec(
        source,
      )?.[0];
    if (spaced) return `remove the space in "${spaced}"`;

    const count = (value: string) =>
      tokens.filter((token) => token.value === value).length;
    if (count('(') > count(')')) return 'a ")" is missing';

    const call = tokens.find(
      ({ value, start }, i) =>
        stateType(value) === '@alias' &&
        tokens[i + 1]?.value === '(' &&
        tokens[i + 1].start === start + value.length,
    )?.value;
    // The reader has said what to write instead of `@container`.
    if (call && RESERVED_ALIASES.has(call)) return;
    if (call) {
      return `Tasty has no state "${call}(…)", and an alias can't have parentheses`;
    }

    const pseudoElement = /::[\w-]+(?:\([^)]*\))?/.exec(source)?.[0];
    if (pseudoElement) {
      return (
        `a pseudo-element is a sub-element: ` +
        `${pseudoElementName(pseudoElement)}: { $: '&${pseudoElement}', … }`
      );
    }
    // A selector, as nested CSS has it.
    if (/^&[:.[]/.test(source) && tokens[1]) {
      const state = tokens[1].value;
      return `write "${state}", or "@own(${state})" in a sub-element, instead of "&${state}"`;
    }
    if (/^[>+~]/.test(source)) {
      return 'another element is a sub-element with a "$", not a state';
    }

    if (unread === '=') {
      return '"=" needs a value right after it: size=large';
    }
    const sign = /[<>]/.exec(unread)?.[0];
    if (sign) {
      // Only a query has lengths.
      return /\d[a-z%]/i.test(source)
        ? 'a query goes in @media(…) or @(…)'
        : `a modifier has no "${sign}". Write each value: size=3 | size=4`;
    }
    return unread && `cannot read "${excerpt(unread)}"`;
  });
}

/**
 * Builds the condition of a state expression, or finds out that Tasty can't
 * read it.
 */
class ConditionReader implements StateReader<ConditionNode> {
  /** Set once the key is broken. Empty in a production bundle. */
  private problem?: string;
  /** The text of the key, for a warning. */
  private source?: string;

  constructor(
    private readonly options: ParseStateKeyOptions,
    private readonly scope: 'state' | 'parent' = 'state',
  ) {}

  read(source: string): ReadResult {
    checkInDevBuild(() => (this.source = source));
    let unread = '';
    const tokens = tokenizeStateKey(source, (char) => (unread += char));
    if (unread) this.fail();

    const condition = readStateExpression(tokens, this);
    if (this.problem === undefined) return condition;

    checkInDevBuild(() => {
      this.problem = describeText(source, tokens, unread) || this.problem;
    });
    return this.problem;
  }

  /** Marks the key as broken. What is read after that has no effect. */
  private fail(problem = ''): ConditionNode {
    this.problem ||= problem;
    return trueCondition();
  }

  private empty(raw: string): ConditionNode {
    checkInDevBuild(() => this.fail(`"${raw}" is empty`));
    return this.fail();
  }

  readonly and = and;
  readonly or = or;
  readonly not = not;

  xor(
    left: ConditionNode,
    right: ConditionNode,
    operands: number,
  ): ConditionNode {
    // Once for a chain, at the first operand that is too much.
    checkInDevBuild(() => {
      if (operands !== MAX_XOR_OPERANDS + 1) return;
      emitWarning(
        'XOR_CHAIN_TOO_LONG',
        `State key "${excerpt(this.source!)}" joins more than ` +
          `${MAX_XOR_OPERANDS} states with "^", and each one doubles its CSS. ` +
          `Write fewer, or set one modifier for all of them.`,
      );
    });

    // XOR: (A & !B) | (!A & B)
    return or(and(left, not(right)), and(not(left), right));
  }

  missing(next?: StateToken): ConditionNode {
    checkInDevBuild(() =>
      this.fail(
        next
          ? `a state is missing before "${next.value}"`
          : 'a state is missing at the end',
      ),
    );
    return this.fail();
  }

  unclosed(): void {
    this.fail();
  }

  unexpected([{ value }]: StateToken[]): void {
    checkInDevBuild(() =>
      this.fail(
        value === ')'
          ? 'nothing opens the ")"'
          : `there is no operator before "${excerpt(value)}"`,
      ),
    );
    this.fail();
  }

  state({ value }: StateToken): ConditionNode {
    switch (stateType(value)) {
      case '@starting':
        return createStartingCondition();

      case '@media:':
        return createMediaTypeCondition(
          value.slice('@media:'.length) as MediaType,
        );

      case '@media(':
        return this.parseMediaQuery(value);
      case '@supports(':
        return this.parseSupportsQuery(value);
      case '@root(':
        return createRootCondition(this.readInner(value, stateArgument(value)));
      case '@parent(':
        return this.parseParentState(value);
      case '@own(':
        return createOwnCondition(this.readInner(value, stateArgument(value)));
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
      case 'key':
        return this.parseModifier(value);

      default:
        // Only an odd letter case is left: `@Media(…)`.
        checkInDevBuild(() => {
          const name = value.slice(0, value.indexOf('('));
          this.fail(`write ${name.toLowerCase()}(…) instead of ${name}(…)`);
        });
        return this.fail();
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
    if (!fn) return createPseudoCondition(raw);

    // Auto-complete trailing combinator: :has(Icon >) → :has(... > *)
    const content = transformSelectorContent(stateArgument(raw)).replace(
      /([>+~])\s*$/,
      '$1 *',
    );
    if (!content.trim()) return this.empty(raw);

    return fn === 'not'
      ? not(createPseudoCondition(`:is(${content})`))
      : createPseudoCondition(`:${fn}(${content})`);
  }

  /**
   * Parse an attribute selector (e.g., [disabled], [data-state="active"]).
   *
   * Single, simple attribute selectors become structured modifiers so the
   * pipeline can reason about their mutual exclusivity (same attribute,
   * different value can never match at once). Complex forms (~=, |=, case
   * flags, namespaces, multiple attrs, combinators, a quote inside the value)
   * stay opaque pseudos.
   */
  private parseAttribute(raw: string): ConditionNode {
    const match =
      /^\[\s*([a-zA-Z_][\w-]*)(?:\s*(=|\^=|\$=|\*=)\s*(?:"([^"]*)"|'([^'"]*)'|([^\]\s"']+)))?\s*\]$/.exec(
        raw,
      );
    if (!match) return createPseudoCondition(raw);

    const [, attribute, operator, dq, sq, bare] = match;
    // Without an operator it is a boolean attribute: [data-disabled]
    return createModifierCondition(
      attribute,
      operator === undefined ? undefined : (dq ?? sq ?? bare),
      (operator ?? '=') as '=' | '^=' | '$=' | '*=',
    );
  }

  private readQuery(raw: string): ReturnType<typeof readStateQuery> {
    const result = readStateQuery(raw);
    if (!result) {
      checkInDevBuild(() => this.fail(describeQueryProblem(raw)));
      this.fail();
    }
    return result;
  }

  /** Parse a `@media(...)` query. */
  private parseMediaQuery(raw: string): ConditionNode {
    const query = this.readQuery(raw)?.query;
    if (!query) return trueCondition();

    if (query.type === 'range' && DIMENSION.test(query.name)) {
      return createMediaDimensionCondition(
        query.name as 'width' | 'height',
        ...readBounds(query),
      );
    }

    if (query.type !== 'feature') {
      return createMediaFeatureCondition(queryToCSS(query));
    }

    const { name, value } = query;
    return value === undefined && MEDIA_TYPES.has(name)
      ? createMediaTypeCondition(name as MediaType)
      : createMediaFeatureCondition(name, value && expandValue(name, value));
  }

  /** Read the states inside `@root(...)`, `@own(...)` or `@parent(...)`. */
  private readInner(
    raw: string,
    content: string,
    scope: 'state' | 'parent' = 'state',
  ): ConditionNode {
    if (!content.trim()) return this.empty(raw);

    const inner = readStateKey(content, this.options, scope);
    if (typeof inner === 'string') return this.fail(inner);

    if (!isOfElement(inner)) {
      checkInDevBuild(() => {
        const name = raw.slice(0, raw.indexOf('('));
        const other = tokenizeStateKey(content, () => {
          // The key was read above, so all of it can be read.
        }).find(
          (token) =>
            !isStateOperator(token) &&
            !isOfElement(
              readStateKey(token.value, this.options) as ConditionNode,
            ),
        )!.value;
        const operator =
          inner.kind === 'compound' && inner.operator === 'OR' ? '|' : '&';
        this.fail(
          `${name}() can't contain "${other}". ` +
            `Write ${name}(…) ${operator} ${other}`,
        );
      });
      return this.fail();
    }

    return inner;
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
    checkInDevBuild(() => {
      const at = outlineOf(condition).indexOf('>');
      if (at === -1) return;
      const [name = 'Group'] = [condition.slice(0, at), condition.slice(at + 1)]
        .map((part) => part.replace(/^[\s,]+|[\s,]+$/g, ''))
        .filter(Boolean);
      this.fail(`for the direct parent, write @parent(${name}, >)`);
    });
    return createParentCondition(
      this.readInner(raw, condition, 'parent'),
      direct,
    );
  }

  /**
   * Parse @supports(...) query
   *
   * Syntax:
   *   @supports(display: grid)     → @supports (display: grid)
   *   @supports($, :has(*))        → @supports selector(:has(*))
   */
  private parseSupportsQuery(raw: string): ConditionNode {
    const query = this.readQuery(raw)?.query;
    if (!query) return trueCondition();

    return query.type === 'selector'
      ? createSupportsCondition('selector', query.selector)
      : createSupportsCondition('feature', queryToCSS(query));
  }

  /** Parse a `@(...)` container query. */
  private parseContainerQuery(raw: string): ConditionNode {
    const result = this.readQuery(raw);
    if (!result) return trueCondition();
    const { container, query } = result;

    if (query.type === 'style') {
      return createContainerStyleCondition(
        normalizeDslName(query.name),
        // Without a value, it checks that the property exists: @($variant)
        query.value === undefined ? undefined : toPropertyValue(query.value),
        container,
      );
    }

    if (query.type === 'range' && DIMENSION.test(query.name)) {
      return createContainerDimensionCondition(
        query.name as 'width' | 'height',
        ...readBounds(query),
        container,
      );
    }

    const css = queryToCSS(query);
    return createContainerRawCondition(
      query.type === 'function' ? css : `(${css})`,
      container,
    );
  }

  /** Read the key that a name such as `@mobile` stands for. */
  private parsePredefinedState(raw: string): ConditionNode {
    const { context } = this.options;
    const local = context?.localPredefinedStates[raw];
    const isLocal = local !== undefined;
    const key = local ?? context?.globalPredefinedStates[raw];
    if (key === undefined) {
      checkInDevBuild(() => {
        const state =
          raw === '@container'
            ? '@(…)'
            : raw === '@starting-style'
              ? '@starting'
              : /^@(?:media|supports|root|parent|own)$/.test(raw) &&
                `${raw}(…)`;
        this.fail(
          state
            ? `write ${state} instead of ${raw}`
            : RESERVED_ALIASES.has(raw)
              ? `Tasty has no state "${raw}"`
              : `"${raw}" is not defined in configure({ states }) or in these styles`,
        );
      });
      return this.fail();
    }

    // An alias may reference other aliases. A local alias resolves against
    // the local scope (falling back to global); a global alias resolves
    // against global aliases only, so it means the same in every component
    // and a local override never leaks into it.
    const scopedName = (isLocal ? 'l' : 'g') + raw;

    const start = resolvingAliases.indexOf(scopedName);
    if (start !== -1) {
      checkInDevBuild(() => {
        const chain = [...resolvingAliases.slice(start), scopedName]
          .map((name) => name.slice(1))
          .join(' → ');
        this.fail(`"${raw}" is circular: ${chain}`);
      });
      return this.fail();
    }

    resolvingAliases.push(scopedName);
    try {
      const result = readStateKey(
        key,
        isLocal ? this.options : toGlobalScope(this.options),
        this.scope,
      );
      if (typeof result !== 'string') return result;

      checkInDevBuild(() =>
        // A problem of an alias inside this one names that alias already.
        this.fail(
          result.startsWith('"@') ? result : `"${raw}" is "${key}": ${result}`,
        ),
      );
      return this.fail();
    } finally {
      resolvingAliases.pop();
    }
  }

  /** Parse a modifier: `hovered`, `theme=danger` or `size^=sm`. */
  private parseModifier(raw: string): ConditionNode {
    // It would be `data-aria-expanded`, or `data-data-state`.
    if (/^(?:aria|data)-/.test(raw)) {
      checkInDevBuild(() => {
        const [, prefix, name, operator = '=', value = 'true'] =
          /^(aria|data)-([\w-]*)(?:(\W?=)(.*))?$/.exec(raw)!;
        const state =
          prefix === 'data'
            ? raw.slice('data-'.length)
            : `[aria-${name}${operator}"${unquote(value)}"]`;
        this.fail(`write ${state} instead of ${raw}`);
      });
      return this.fail();
    }

    // Match operators: =, ^=, $=, *=
    const match = raw.match(/^([a-z][a-z0-9-]*)(\^=|\$=|\*=|=)(.+)$/i);
    if (!match) {
      // Inside @parent(), a bare Group is shorthand for element=Group.
      return this.scope === 'parent' && /^[A-Z]/.test(raw)
        ? createModifierCondition('data-element', raw)
        : createBooleanModifier(raw);
    }

    const [, key, operator, value] = match;
    return createModifierCondition(
      `data-${camelToKebab(key)}`,
      // It goes between double quotes.
      unquote(value).replace(/\\?"/g, '\\"'),
      operator as '=' | '^=' | '$=' | '*=',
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

function createBooleanModifier(name: string): ConditionNode {
  return createModifierCondition(`data-${camelToKebab(name)}`);
}

// ============================================================================
// Main Export
// ============================================================================

/**
 * Parse a state key into a condition. A key that Tasty can't read never holds,
 * so the rest of its map works as if the key were not there.
 */
export function parseStateKey(
  stateKey: string,
  options: ParseStateKeyOptions = {},
): ConditionNode {
  // An empty key has no condition, so it always holds
  if (!stateKey) return trueCondition();

  const result = readStateKey(stateKey, options);
  if (typeof result !== 'string') return result;

  checkInDevBuild(() =>
    emitWarning(
      'INVALID_STATE_KEY',
      `State key "${excerpt(stateKey)}" is not valid: ${result}. ` +
        `Tasty ignores this key.`,
    ),
  );
  return falseCondition();
}

function readStateKey(
  stateKey: string,
  options: ParseStateKeyOptions,
  scope: 'state' | 'parent' = 'state',
): ReadResult {
  const trimmed = stateKey.trim();

  // A key in @parent() has no place in the cache: a bare Group is an element
  // there, and a modifier anywhere else.
  if (scope === 'parent') {
    return new ConditionReader(options, scope).read(trimmed);
  }

  // Build cache key including local predefined states (they affect parsing)
  // Global predefined states are set once at initialization and don't change
  const ctx = options.context;
  const localStatesKey =
    ctx && Object.keys(ctx.localPredefinedStates).length > 0
      ? JSON.stringify(ctx.localPredefinedStates)
      : '';
  const cacheKey = trimmed + '\0' + localStatesKey;

  const cached = parseCache.get(cacheKey);
  if (cached !== undefined) return cached;

  checkInDevBuild(() => {
    // The pseudo-classes of Chrome itself, such as
    // `:-internal-autofill-selected`, alone or in `:is(…)`.
    const internal = trimmed.match(/:-internal-[a-z0-9-]+/g);
    if (!internal) return;
    const unique = [...new Set(internal)];
    emitWarning(
      'INTERNAL_PSEUDO_USED',
      `State key "${trimmed}" references internal pseudo-class${unique.length > 1 ? 'es' : ''} ${unique.map((p) => `\`${p}\``).join(', ')}. ` +
        `These are unmatchable from user CSS and can invalidate the surrounding rule in Safari (even inside \`:is(...)\`). ` +
        `Use \`:-webkit-autofill | :autofill\` instead for autofill states.`,
    );
  });

  const result = SIMPLE_MODIFIER_PATTERN.test(trimmed)
    ? createBooleanModifier(trimmed)
    : new ConditionReader(options).read(trimmed);
  parseCache.set(cacheKey, result);

  return result;
}

/**
 * Clear the parse cache. Needed whenever global state aliases change, since
 * cached results do not key on them (tests, both configuration resets).
 */
export function clearParseCache(): void {
  parseCache.clear();
}

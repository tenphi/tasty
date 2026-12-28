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
import { isDevEnv } from '../utils/is-dev-env';
import {
  pseudoElementName,
  transformSelectorContent,
} from '../utils/selector-transform';
import { normalizeDslName } from '../utils/string';
import { parseStyle } from '../utils/styles';
import { checkInDevBuild } from '../utils/warnings';

import type { ConditionNode, NumericBound, StateCondition } from './conditions';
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
const SIMPLE_MODIFIER_PATTERN = /^(?!aria-|data-)[a-z][a-z0-9-]*$/i;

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

/** The first state that `@own()`, `@root()` and `@parent()` can't contain. */
function findNonElementState(node: ConditionNode): StateCondition | undefined {
  if (node.kind === 'compound') {
    for (const child of node.children) {
      const found = findNonElementState(child);
      if (found) return found;
    }
    return undefined;
  }
  return node.kind === 'state' &&
    node.type !== 'modifier' &&
    node.type !== 'pseudo'
    ? node
    : undefined;
}

/** Takes the problem of a broken key. */
type Report = (problem: string) => void;

// The texts are inside of `checkInDevBuild()`, so that a production bundle
// doesn't have them.

function describeUndefined(name: string, report: Report): void {
  checkInDevBuild(() => {
    if (!RESERVED_ALIASES.has(name)) {
      return report(
        `"${name}" is not defined in configure({ states }) or in these styles`,
      );
    }
    const state =
      name === '@container'
        ? '@(…)'
        : name === '@starting-style'
          ? '@starting'
          : /^@(?:media|supports|root|parent|own)$/.test(name) && `${name}(…)`;
    report(
      state
        ? `write ${state} instead of ${name}`
        : `Tasty has no state "${name}"`,
    );
  });
}

/** A modifier with the full name of its attribute. */
function describeAttribute(raw: string, report: Report): void {
  checkInDevBuild(() => {
    const [, prefix, name, operator = '=', value = 'true'] =
      /^(aria|data)-([\w-]*)(?:(\W?=)(.*))?$/.exec(raw)!;
    const state =
      prefix === 'data'
        ? raw.slice('data-'.length)
        : `[aria-${name}${operator}"${unquote(value)}"]`;
    report(`write ${state} instead of ${raw}`);
  });
}

/** What the text of a broken key alone tells about its problem. */
function describeText(
  source: string,
  tokens: StateToken[],
  unread: string,
  report: Report,
): void {
  checkInDevBuild(() => {
    if (isMisusedReservedState(source)) {
      return report(`"_" and "__" can't be combined with other states`);
    }
    const [unequal, name, value] =
      (unread.includes('=') &&
        /([\w-]+)\s*!=+\s*([\w-]+|"[^"]*"|'[^']*')/.exec(source)) ||
      [];
    if (unequal) {
      return report(`write "!${name}=${value}" instead of "${unequal}"`);
    }
    const doubled = /&&|\|\||==/.exec(outlineOf(source))?.[0];
    if (doubled) return report(`write "${doubled[0]}" instead of "${doubled}"`);

    const spaced =
      /(?:@(?:media|supports|root|parent|own)?|:(?:is|has|not|where))\s+\(/i.exec(
        source,
      )?.[0];
    if (spaced) return report(`remove the space in "${spaced}"`);

    const count = (value: string) =>
      tokens.filter((token) => token.value === value).length;
    if (count('(') > count(')')) return report('a ")" is missing');

    const call = tokens.find(
      ({ value, start }, i) =>
        stateType(value) === '@alias' &&
        tokens[i + 1]?.value === '(' &&
        tokens[i + 1].start === start + value.length,
    )?.value;
    // The reader has said what to write instead of `@container`.
    if (call && RESERVED_ALIASES.has(call)) return;
    if (call) {
      return report(
        `Tasty has no state "${call}(…)", and an alias can't have parentheses`,
      );
    }

    // A selector, as nested CSS has it.
    if (/^&[:.[]/.test(source) && tokens[1]) {
      const state = tokens[1].value;
      return report(
        `write "${state}", or "@own(${state})" in a sub-element, instead of "&${state}"`,
      );
    }
    if (/^[>+~]/.test(source)) {
      return report('another element is a sub-element with a "$", not a state');
    }

    if (unread === '=')
      return report('"=" needs a value right after it: size=large');
    const sign = /[<>]/.exec(unread)?.[0];
    if (sign) {
      return report(
        // Only a query has lengths.
        /\d[a-z%]/i.test(source)
          ? 'a query goes in @media(…) or @(…)'
          : `a modifier has no "${sign}". Write each value: size=3 | size=4`,
      );
    }
    const pseudoElement = /::[\w-]+(?:\([^)]*\))?/.exec(source)?.[0];
    if (pseudoElement) {
      return report(
        `a pseudo-element is a sub-element: ` +
          `${pseudoElementName(pseudoElement)}: { $: '&${pseudoElement}', … }`,
      );
    }
    if (unread) report(`cannot read "${excerpt(unread)}"`);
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

    describeText(source, tokens, unread, (problem) => {
      this.problem = problem;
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
        return createStartingCondition(false, value);

      case '@media:':
        return createMediaTypeCondition(
          value.slice('@media:'.length) as MediaType,
          false,
          value,
        );

      case '@media(':
        return this.parseMediaQuery(value);
      case '@supports(':
        return this.parseSupportsQuery(value);
      case '@root(':
        return createRootCondition(
          this.readInner(value, stateArgument(value)),
          false,
          value,
        );
      case '@parent(':
        return this.parseParentState(value);
      case '@own(':
        return createOwnCondition(
          this.readInner(value, stateArgument(value)),
          false,
          value,
        );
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
    if (!fn) return createPseudoCondition(raw, false, raw);

    // Auto-complete trailing combinator: :has(Icon >) → :has(... > *)
    const content = transformSelectorContent(stateArgument(raw)).replace(
      /([>+~])\s*$/,
      '$1 *',
    );
    if (!content.trim()) return this.empty(raw);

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
   * flags, namespaces, multiple attrs, combinators, a quote inside the value)
   * stay opaque pseudos.
   */
  private parseAttribute(raw: string): ConditionNode {
    const match =
      /^\[\s*([a-zA-Z_][\w-]*)(?:\s*(=|\^=|\$=|\*=)\s*(?:"([^"]*)"|'([^'"]*)'|([^\]\s"']+)))?\s*\]$/.exec(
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

  private readQuery(raw: string): ReturnType<typeof readStateQuery> {
    const result = readStateQuery(raw);
    if (!result) {
      describeQueryProblem(raw, (problem) => this.fail(problem));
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
        false,
        raw,
      );
    }

    if (query.type !== 'feature') {
      return createMediaFeatureCondition(
        queryToCSS(query),
        undefined,
        false,
        raw,
      );
    }

    const { name, value } = query;
    return value === undefined && MEDIA_TYPES.has(name)
      ? createMediaTypeCondition(name as MediaType, false, raw)
      : createMediaFeatureCondition(
          name,
          value && expandValue(name, value),
          false,
          raw,
        );
  }

  /** Read the states inside `@root(...)`, `@own(...)` or `@parent(...)`. */
  private readInner(
    raw: string,
    content: string,
    scope: 'state' | 'parent' = 'state',
  ): ConditionNode {
    if (!content.trim()) return this.empty(raw);

    // A key in @parent() has no place in the cache: a bare Group is an element
    // there, and a modifier anywhere else.
    const inner =
      scope === 'parent'
        ? new ConditionReader(this.options, scope).read(content)
        : readStateKey(content, this.options);
    if (typeof inner === 'string') return this.fail(inner);

    const other = findNonElementState(inner);
    if (other) {
      checkInDevBuild(() => {
        const name = raw.slice(0, raw.indexOf('('));
        const operator =
          inner.kind === 'compound' && inner.operator === 'OR' ? '|' : '&';
        this.fail(
          `${name}() can't contain "${other.raw}". ` +
            `Write ${name}(…) ${operator} ${other.raw}`,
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
        .map((part) => part.trim())
        .filter(Boolean);
      this.fail(`for the direct parent, write @parent(${name}, >)`);
    });
    return createParentCondition(
      this.readInner(raw, condition, 'parent'),
      direct,
      false,
      raw,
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
      ? createSupportsCondition('selector', query.selector, false, raw)
      : createSupportsCondition('feature', queryToCSS(query), false, raw);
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
        false,
        raw,
      );
    }

    if (query.type === 'range' && DIMENSION.test(query.name)) {
      return createContainerDimensionCondition(
        query.name as 'width' | 'height',
        ...readBounds(query),
        container,
        false,
        raw,
      );
    }

    const css = queryToCSS(query);
    return createContainerRawCondition(
      query.type === 'function' ? css : `(${css})`,
      container,
      false,
      raw,
    );
  }

  /** Read the key that a name such as `@mobile` stands for. */
  private parsePredefinedState(raw: string): ConditionNode {
    const { context } = this.options;
    const local = context?.localPredefinedStates[raw];
    const isLocal = local !== undefined;
    const key = local ?? context?.globalPredefinedStates[raw];
    if (key === undefined) {
      describeUndefined(raw, (problem) => this.fail(problem));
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
      describeAttribute(raw, (problem) => this.fail(problem));
      return this.fail();
    }

    // Match operators: =, ^=, $=, *=
    const match = raw.match(/^([a-z][a-z0-9-]*)(\^=|\$=|\*=|=)(.+)$/i);
    if (!match) {
      // Inside @parent(), a bare Group is shorthand for element=Group.
      return this.scope === 'parent' && /^[A-Z]/.test(raw)
        ? createModifierCondition('data-element', raw, '=', false, raw)
        : createBooleanModifier(raw);
    }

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
): ReadResult {
  const trimmed = stateKey.trim();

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

  // Warn about `:-internal-*` pseudo-classes. The cache miss above
  // means we only emit the warning the first time we encounter a
  // given key (subsequent identical keys reuse the cached result and
  // skip this scan). The regex catches both bare uses and references
  // inside `:is(...)` / `:has(...)` / `:not(...)` / `:where(...)`.
  //
  // Behind `isDevEnv()`, because only a warning needs the scan. The text comes
  // first, because reading the environment is slow.
  if (trimmed.includes(':-internal-') && isDevEnv()) {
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

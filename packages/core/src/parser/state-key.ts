/**
 * State notation, the language of state map keys: `hovered & !@media(w < 768px)`.
 *
 * This file only reads a key. The pipeline builds CSS conditions from what it
 * reads (`src/pipeline/parseStateKey.ts`), and the ESLint plugin checks the
 * names in a key (`packages/eslint-plugin/src/parsers/state-key-parser.ts`), so
 * both always read a key the same way.
 */

import { skipSelectorLiteral } from '../utils/selector-transform';
import { DEFAULT_STATE, FLOOR_STATE } from '../utils/state-map';

// ============================================================================
// Tokens
// ============================================================================

export interface StateToken {
  /** An operator, with a `,` between states read as `|`, or a state as written. */
  value: string;
  /** Where the token starts in the key. */
  start: number;
}

const OPERATORS = new Set(['&', '|', '!', '^', '(', ')']);

/** Whether a token is an operator or a parenthesis, not a state. */
export function isStateOperator(token: StateToken): boolean {
  return OPERATORS.has(token.value);
}

/**
 * A state that takes parentheses. `:nth-child()` with nothing inside is not
 * one: CSS has no such selector.
 */
const FUNCTION_START =
  /@(?:media|supports|root|parent|own)?\(|:(?:is|has|not|where)\(|:[-a-z][a-z0-9-]*\((?!\))/iy;

/**
 * Modifier and class names may be a single letter (`x`, `.x`), the same as a
 * value modifier's name (`x=1`) and the `data-x` attribute `mods={{ x: true }}`
 * renders. A class is any name that CSS takes: `.is_open`, `.sm\\:flex`.
 */
const SIMPLE_STATE =
  /@media:[a-z]+|@[a-z][a-z0-9-]*|[a-z][a-z0-9-]*(?:\^=|\$=|\*=|=)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,&|!^()="][^\s,&|!^()"]*)|[a-z][a-z0-9-]*|:[-a-z][a-z0-9-]*|\.(?!-?\d)(?:[\w\-\u0080-\uffff]|\\.)+/iy;

/**
 * Split a key into operators and states. Text that is neither is skipped, and
 * `onUnread` gets each such character.
 */
export function tokenizeStateKey(
  key: string,
  onUnread: (char: string, index: number) => void,
): StateToken[] {
  const tokens: StateToken[] = [];

  let i = 0;
  while (i < key.length) {
    // Functions, attributes and quoted values consume their own commas.
    const char = key[i] === ',' ? '|' : key[i];

    if (char === ' ') {
      i++;
      continue;
    }

    if (OPERATORS.has(char)) {
      tokens.push({ value: char, start: i });
      i++;
      continue;
    }

    const end = stateEnd(key, i);
    if (end !== -1) {
      tokens.push({ value: key.slice(i, end), start: i });
      i = end;
      continue;
    }

    if (!/\s/.test(char)) onUnread(char, i);
    i++;
  }

  return tokens;
}

/** The index after the state that starts at `start`, or -1 when none does. */
function stateEnd(key: string, start: number): number {
  const first = key[start];
  if (first === '[') {
    const end = balancedEnd(key, start);
    return end > start + 2 ? end : -1;
  }

  if (first === '@' || first === ':') {
    FUNCTION_START.lastIndex = start;
    if (FUNCTION_START.test(key)) {
      const end = balancedEnd(key, FUNCTION_START.lastIndex - 1);
      if (end !== -1) return end;
    }
  }

  SIMPLE_STATE.lastIndex = start;
  return SIMPLE_STATE.test(key) ? SIMPLE_STATE.lastIndex : -1;
}

/** The index after the bracket that closes `open`, ignoring quoted ones. */
function balancedEnd(key: string, open: number): number {
  const opening = key[open];
  const closing = opening === '(' ? ')' : ']';
  let depth = 1;
  for (let i = open + 1; i < key.length; i++) {
    if (key[i] === opening) depth++;
    else if (key[i] === closing) depth--;
    else i = skipSelectorLiteral(key, i);
    if (depth === 0) return i + 1;
  }
  return -1;
}

// ============================================================================
// Grammar
// ============================================================================

/**
 * XOR operands a chain may have before a warning: `a ^ b ^ c ^ d` is 8
 * OR branches (2^(n-1)), so longer chains risk exponential growth.
 */
export const MAX_XOR_OPERANDS = 4;

/** What a reader of state notation makes of each piece. */
export interface StateReader<T> {
  state(token: StateToken): T;
  and(left: T, right: T): T;
  or(left: T, right: T): T;
  /** `operands` counts the chain so far: 3 at the second `^` of `a ^ b ^ c`. */
  xor(left: T, right: T, operands: number): T;
  not(operand: T): T;
  /** No state where one must be, between `previous` and `next`. */
  missing(next?: StateToken, previous?: StateToken): T;
  /** A `(` that is never closed. It ends with the key. */
  unclosed(open: StateToken): void;
  /** What is left when the expression ends early: `b` in `a b`. */
  unexpected(rest: StateToken[]): void;
}

/**
 * Read tokens as an expression. Operators bind in the order of C and
 * JavaScript, the tightest first: `!`, `&`, `^`, `|`.
 */
export function readStateExpression<T>(
  tokens: StateToken[],
  reader: StateReader<T>,
): T {
  let pos = 0;

  const match = (operator: string): boolean => {
    if (tokens[pos]?.value !== operator) return false;
    pos++;
    return true;
  };

  function or(): T {
    let left = xor();
    while (match('|')) left = reader.or(left, xor());
    return left;
  }

  function xor(): T {
    let left = and();
    let operands = 1;
    while (match('^')) left = reader.xor(left, and(), ++operands);
    return left;
  }

  function and(): T {
    let left = unary();
    while (match('&')) left = reader.and(left, unary());
    return left;
  }

  function unary(): T {
    return match('!') ? reader.not(unary()) : primary();
  }

  function primary(): T {
    const token = tokens[pos];

    if (match('(')) {
      const inner = or();
      if (!match(')')) reader.unclosed(token);
      return inner;
    }

    if (token && !isStateOperator(token)) {
      pos++;
      return reader.state(token);
    }

    return reader.missing(token, tokens[pos - 1]);
  }

  const result = or();
  if (pos < tokens.length) reader.unexpected(tokens.slice(pos));
  return result;
}

// ============================================================================
// States
// ============================================================================

/** A kind of state, named by how it starts. */
export type StateType =
  | '@media('
  | '@supports('
  | '@root('
  | '@parent('
  | '@own('
  /** A container query. */
  | '@('
  | '@starting'
  /** A media type: `@media:print`. */
  | '@media:'
  /** `@mobile`, a name from the config or from the component's own styles. */
  | '@alias'
  /** A pseudo-class: `:hover`, `:is(…)`. */
  | ':'
  /** A class: `.active`. */
  | '.'
  /** An attribute: `[open]`. */
  | '['
  /** `size=large` */
  | 'key='
  /** `hovered` */
  | 'key';

/**
 * What kind of state a token from {@link tokenizeStateKey} is. A function that
 * does not exist, such as `@Media(…)`, gives a type of its own: `@Media(`.
 */
export function stateType(state: string): StateType | `@${string}(` {
  const first = state[0];
  if (first === '@') {
    if (state === '@starting') return state;
    if (state.startsWith('@media:')) return '@media:';
    const open = state.indexOf('(');
    return open === -1 ? '@alias' : `@${state.slice(1, open)}(`;
  }
  if (first === ':' || first === '.' || first === '[') return first;
  return state.includes('=') ? 'key=' : 'key';
}

/**
 * The names that a state alias can't have. An at-rule of CSS can become a part
 * of Tasty, as `@keyframes` is, so its name must stay free.
 */
export const RESERVED_ALIASES = /* @__PURE__ */ new Set(
  // Tasty's own names
  /* @__PURE__ */ (
    '@root @parent @own @starting @inherit @ancestor ' +
    // The at-rules of CSS
    '@apply @charset @color-profile @container @contents @counter-style ' +
    '@custom-media @custom-selector @else @font-face @font-feature-values ' +
    '@font-palette-values @function @import @keyframes @layer @media @mixin ' +
    '@namespace @page @position-try @property @scope @starting-style ' +
    '@supports @view-transition @when'
  ).split(' '),
);

/** What is between the parentheses of a state: `hovered` in `@own(hovered)`. */
export function stateArgument(state: string): string {
  return state.slice(state.indexOf('(') + 1, -1);
}

/** Split `Group, >` of `@parent(Group, >)`, where `>` means the direct parent. */
export function readParentArgument(argument: string): {
  condition: string;
  direct: boolean;
} {
  const condition = argument.trim();
  const comma = condition.lastIndexOf(',');
  const direct = comma !== -1 && condition.slice(comma + 1).trim() === '>';
  return {
    condition: direct ? condition.slice(0, comma).trim() : condition,
    direct,
  };
}

/** Split `card, w < 600px` of `@(card, w < 600px)`. The name is optional. */
export function readContainerArgument(argument: string): {
  name?: string;
  condition: string;
  /** `$variant=primary`, `scroll-state(…)`, or a query of the size. */
  query: 'style' | 'function' | 'size';
} {
  const comma = outlineOf(argument).indexOf(',');
  const condition = argument.slice(comma + 1).trim();
  return {
    name: comma === -1 ? undefined : argument.slice(0, comma).trim(),
    condition,
    query: condition.startsWith('$')
      ? 'style'
      : /^[a-zA-Z][\w-]*\s*\(/.test(condition)
        ? 'function'
        : 'size',
  };
}

/**
 * The text with `_` for everything inside its parentheses and quotes, so that a
 * search finds only what is outside. It is as long as the text: an index in one
 * is an index in the other.
 */
export function outlineOf(text: string): string {
  // Most texts have nothing to hide.
  if (!/[()"'\\]|\/\*/.test(text)) return text;

  let outline = '';
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const end = Math.min(skipSelectorLiteral(text, i), text.length - 1);
    if (end !== i) {
      outline += '_'.repeat(end - i + 1);
      i = end;
      continue;
    }
    if (text[i] === ')') depth--;
    outline += depth > 0 ? '_' : text[i];
    if (text[i] === '(') depth++;
  }
  return outline;
}

const DIMENSION_SHORTHANDS: Record<string, string> = {
  w: 'width',
  h: 'height',
  is: 'inline-size',
  bs: 'block-size',
};

/** Expand `w`, `h`, `is` and `bs` in a media or container query. */
export function expandDimensionShorthands(condition: string): string {
  return condition.replace(
    /\b(?:w|h|is|bs)\b/g,
    (name) => DIMENSION_SHORTHANDS[name],
  );
}

/**
 * Whether a key combines `_`, the default state, or `__`, the fallback floor,
 * with other states: `_ & hovered`. Each must be on its own. A `_` inside a
 * longer name, such as `_private`, is neither.
 */
export function isMisusedReservedState(key: string): boolean {
  if (key === DEFAULT_STATE || key === FLOOR_STATE || !key.includes('_')) {
    return false;
  }
  return /(?:^|[\s&|^,(])__?(?:[\s&|^,)]|$)/.test(key);
}

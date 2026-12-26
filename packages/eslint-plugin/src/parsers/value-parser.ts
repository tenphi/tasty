/**
 * Checks style values. Tasty's own code splits them into tokens and says what a
 * name, a number or a color function looks like. This file decides which tokens
 * are known, and what to report for the others.
 */

import {
  COLOR_FUNCS,
  RE_FALLBACK,
  RE_NAME,
  RE_NUMBER,
  RE_RAW_UNIT,
  RE_UNIT_NUM,
  isColorKeyword,
  isCompound,
  readNameToken,
  stripComments,
} from '../tasty-source.js';
import { BUILT_IN_UNITS, CSS_UNITS } from '../constants.js';
import { findUsualCase, validateColorTokenSyntax } from '../utils.js';
import {
  checkBracketBalance,
  scanTokens,
  splitTopLevelCommas,
} from './utils.js';

// ============================================================================
// Types
// ============================================================================

export type ValueToken =
  | { type: 'color-token'; name: string; opacity?: string; raw: string }
  | { type: 'color-ref'; name: string; raw: string }
  /** A CSS named color (`rebeccapurple`) or system color (`Canvas`). */
  | { type: 'color-keyword'; raw: string }
  | { type: 'custom-prop'; name: string; raw: string }
  | { type: 'custom-prop-ref'; name: string; raw: string }
  | { type: 'custom-unit'; value: number; unit: string; raw: string }
  | { type: 'css-unit'; value: number; unit: string; raw: string }
  | { type: 'number'; value: number; raw: string }
  /** An unspaced `<ratio>`, such as `16/10`; the spaced form is two parts. */
  | { type: 'ratio'; raw: string }
  | { type: 'keyword'; value: string }
  | { type: 'css-function'; name: string; args: string; raw: string }
  /**
   * A Tasty CSS `@function` call: `$$name(args)` (emits native `--name(args)`).
   * Distinct from `custom-prop-ref`, which is the bare `$$name` form that
   * `transition` uses to name a custom property.
   */
  | { type: 'tasty-function'; name: string; args: string; raw: string }
  | { type: 'string'; value: string; raw: string }
  | { type: 'important'; raw: string }
  | { type: 'group-expr'; inner: string; raw: string }
  | { type: 'unknown'; raw: string };

export interface ValueError {
  message: string;
  /** The token the error is about. */
  raw?: string;
}

export interface ValuePart {
  tokens: ValueToken[];
}

export interface ValueGroup {
  parts: ValuePart[];
}

export interface ValueParseResult {
  groups: ValueGroup[];
  errors: ValueError[];
}

export interface ValueParserOptions {
  knownUnits?: Set<string> | string[];
  knownFuncs?: Set<string> | string[];
  skipUnitValidation?: boolean;
  skipFuncValidation?: boolean;
}

// ============================================================================
// Constants
// ============================================================================

/** Tasty folds letter case, but lint asks for the usual one: `2x`, not `2X`. */
const RE_UNIT_NUM_ANY_CASE = new RegExp(RE_UNIT_NUM, 'i');

/** An unspaced `<ratio>`, such as `16/10`. */
const RE_RATIO = /^(?:\d*\.\d+|\d+)\/(?:\d*\.\d+|\d+)$/;

/** The color functions that Tasty adds to those of CSS. */
const TASTY_COLOR_FUNCS = new Set(['okhsl', 'okhst']);

/** CSS functions other than color functions. */
const CSS_FUNCS = new Set([
  'calc',
  'calc-size',
  'min',
  'max',
  'clamp',
  'abs',
  'sign',
  'round',
  'mod',
  'rem',
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'atan2',
  'pow',
  'sqrt',
  'hypot',
  'log',
  'exp',
  'var',
  'env',
  'attr',
  'counter',
  'counters',
  'image-set',
  'cross-fade',
  'image',
  'paint',
  'element',
  'linear-gradient',
  'radial-gradient',
  'conic-gradient',
  'repeating-linear-gradient',
  'repeating-radial-gradient',
  'repeating-conic-gradient',
  'url',
  'fit-content',
  'minmax',
  'repeat',
  'cubic-bezier',
  'steps',
  'linear',
  'rotate',
  'scale',
  'translate',
  'skew',
  'matrix',
  'perspective',
  'rotate3d',
  'rotateX',
  'rotateY',
  'rotateZ',
  'scale3d',
  'scaleX',
  'scaleY',
  'scaleZ',
  'translate3d',
  'translateX',
  'translateY',
  'translateZ',
  'skewX',
  'skewY',
  'matrix3d',
  'blur',
  'brightness',
  'contrast',
  'drop-shadow',
  'grayscale',
  'hue-rotate',
  'invert',
  'opacity',
  'saturate',
  'sepia',
  'polygon',
  'circle',
  'ellipse',
  'inset',
  'path',
  'xywh',
  'rect',
  'ray',
  'light-dark',
  'anchor',
  'anchor-size',
  'scroll',
  'view',
  'symbols',
]);

const VALUE_KEYWORDS = new Set([
  'auto',
  'none',
  'normal',
  'inherit',
  'initial',
  'unset',
  'revert',
  'revert-layer',
  'max-content',
  'min-content',
  'fit-content',
  'stretch',
  'transparent',
  'currentcolor',
  'currentColor',
  // display
  'block',
  'inline',
  'inline-block',
  'flex',
  'inline-flex',
  'grid',
  'inline-grid',
  'contents',
  'table',
  'table-row',
  'table-cell',
  'list-item',
  'flow-root',
  // position
  'static',
  'relative',
  'absolute',
  'fixed',
  'sticky',
  // overflow
  'visible',
  'hidden',
  'scroll',
  'clip',
  'overlay',
  // flex/align
  'center',
  'start',
  'end',
  'flex-start',
  'flex-end',
  'space-between',
  'space-around',
  'space-evenly',
  'baseline',
  // flow
  'row',
  'column',
  'row-reverse',
  'column-reverse',
  'wrap',
  'nowrap',
  'wrap-reverse',
  'dense',
  // border
  'solid',
  'dashed',
  'dotted',
  'double',
  'groove',
  'ridge',
  'outset',
  // directional
  'top',
  'right',
  'bottom',
  'left',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
  // radius shapes
  'round',
  'ellipse',
  'leaf',
  'backleaf',
  // dimension modifiers
  'min',
  'max',
  // text
  'bold',
  'bolder',
  'lighter',
  'italic',
  'oblique',
  'uppercase',
  'lowercase',
  'capitalize',
  'line-through',
  'underline',
  'overline',
  'wavy',
  // cursor
  'pointer',
  'default',
  'text',
  'move',
  'grab',
  'grabbing',
  'not-allowed',
  'crosshair',
  'wait',
  'help',
  'col-resize',
  'row-resize',
  'n-resize',
  's-resize',
  'e-resize',
  'w-resize',
  'ne-resize',
  'nw-resize',
  'se-resize',
  'sw-resize',
  'ew-resize',
  'ns-resize',
  'zoom-in',
  'zoom-out',
  // misc
  'cover',
  'contain',
  'fill',
  'no-repeat',
  'repeat-x',
  'repeat-y',
  'border-box',
  'padding-box',
  'content-box',
  'break-word',
  'break-all',
  'keep-all',
  'anywhere',
  'pre',
  'pre-wrap',
  'pre-line',
  'balance',
  'smooth',
  'horizontal',
  'vertical',
  'both',
  'mandatory',
  'proximity',
  // white-space
  'collapse',
  'preserve',
  'preserve-breaks',
  'break-spaces',
  // text-wrap
  'pretty',
  'stable',
  // will-change
  'transform',
  'opacity',
  // animation
  'infinite',
  'alternate',
  'alternate-reverse',
  'reverse',
  'forwards',
  'backwards',
  'running',
  'paused',
  'ease',
  'ease-in',
  'ease-out',
  'ease-in-out',
  'step-start',
  'step-end',
  // scrollbar
  'thin',
  'always',
  'both-edges',
  // width/height
  'fixed',
  // shadow
  'inset',
  // textOverflow
  'clip',
  // other
  'ltr',
  'rtl',
  'embed',
  'isolate',
  'isolate-override',
  'plaintext',
  'horizontal-tb',
  'vertical-rl',
  'vertical-lr',
  'sideways-rl',
  'sideways-lr',
  'monospace',
  'serif',
  'sans-serif',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'to',
  // misc
  'strong',
  'tight',
  'icon',
]);

// ============================================================================
// Classifier
// ============================================================================

function toSet(input?: Set<string> | string[]): Set<string> {
  if (!input) return new Set();
  return input instanceof Set ? input : new Set(input);
}

/** Report a token that cannot be read. */
function invalid(
  raw: string,
  message: string,
  errors: ValueError[],
): ValueToken {
  errors.push({ message, raw });
  return { type: 'unknown', raw };
}

/**
 * Reports the colors that Tasty leaves out inside a function or a fallback. A
 * wrong opacity is not one of them: `valid-color-token` reports it.
 */
function reportInnerColors(inner: string, errors: ValueError[]): void {
  const found = parseValue(inner, {
    skipUnitValidation: true,
    skipFuncValidation: true,
  }).errors;
  errors.push(...found.filter(({ raw }) => raw && /^\(|#.*[+/]|\+#/.test(raw)));
}

function classifyToken(
  token: string,
  errors: ValueError[],
  opts: ValueParserOptions,
): ValueToken {
  // Quoted strings
  if (
    (token.startsWith('"') && token.endsWith('"')) ||
    (token.startsWith("'") && token.endsWith("'"))
  ) {
    return { type: 'string', value: token.slice(1, -1), raw: token };
  }

  // !important
  if (token === '!important') {
    return { type: 'important', raw: token };
  }

  // `$$name(…)` calls a Tasty `@function`. The bare `$$name` and `##name` are
  // the property references that `transition` uses.
  if (token.startsWith('$$') || token.startsWith('##')) {
    const nameToken = readNameToken(token);
    if (nameToken) {
      const { name, args } = nameToken;
      if (args !== undefined) {
        return { type: 'tasty-function', name, args, raw: token };
      }
      return {
        type: token[0] === '#' ? 'color-ref' : 'custom-prop-ref',
        name,
        raw: token,
      };
    }

    const what =
      token.indexOf('(') > 2 && token.endsWith(')')
        ? 'function name in'
        : token[0] === '#'
          ? 'color reference'
          : 'custom property reference';
    return invalid(token, `Invalid ${what} '${token}'.`, errors);
  }

  // Compound color: #name+#name.N
  if (isCompound(token)) return classifyCompoundColor(token, errors);

  // Custom property: $name
  if (token.startsWith('$')) {
    const name = token.slice(1);
    return RE_NAME.test(name)
      ? { type: 'custom-prop', name, raw: token }
      : invalid(token, `Invalid custom property syntax '${token}'.`, errors);
  }

  // Color token: #name, #name.N, #name.$prop
  if (token.startsWith('#')) return classifyColorToken(token, errors);

  // Parenthesized expression: (expr) — fallback, auto-calc, etc.
  if (token.startsWith('(')) {
    const end = token.lastIndexOf(')');
    const isWhole = end === token.length - 1;
    const inner = token.slice(1, end);

    if (!(isWhole && RE_FALLBACK.test(inner.trim())) && holdsColor(inner)) {
      return invalid(
        token,
        `'${token}' is ignored: parentheses around a color are only for a fallback, such as '(#name, #other.5)', which starts with a token without an opacity. For anything else, define a token first.`,
        errors,
      );
    }
    if (isWhole) {
      reportInnerColors(inner, errors);
      return { type: 'group-expr', inner, raw: token };
    }
  }

  // Function call: name(...)
  const openIdx = token.indexOf('(');
  if (openIdx > 0 && token.endsWith(')')) {
    const name = token.slice(0, openIdx);
    const knownFuncs = toSet(opts.knownFuncs);

    if (
      !opts.skipFuncValidation &&
      !isColorFunction(name) &&
      !CSS_FUNCS.has(name) &&
      !knownFuncs.has(name)
    ) {
      const usual = findUsualCase(
        name,
        COLOR_FUNCS,
        TASTY_COLOR_FUNCS,
        CSS_FUNCS,
        knownFuncs,
      );
      errors.push({
        message: `Unknown function '${name}()'.${usual ? ` Write it as '${usual}()'.` : ''}`,
        raw: token,
      });
    }

    const args = token.slice(openIdx + 1, -1);
    if (name.toLowerCase() !== 'url') reportInnerColors(args, errors);

    return { type: 'css-function', name, args, raw: token };
  }

  // Unit number: 2x, 1.5r, 10px, 1fr
  const unit = token.match(RE_UNIT_NUM_ANY_CASE)?.[1];
  if (unit) {
    const value = parseFloat(token);
    const knownUnits = toSet(opts.knownUnits);

    if (
      opts.skipUnitValidation ||
      BUILT_IN_UNITS.has(unit) ||
      knownUnits.has(unit)
    ) {
      return { type: 'custom-unit', value, unit, raw: token };
    }
    if (CSS_UNITS.has(unit)) {
      return { type: 'css-unit', value, unit, raw: token };
    }
    const usual = findUsualCase(unit, BUILT_IN_UNITS, CSS_UNITS, knownUnits);
    return invalid(
      token,
      `Unknown unit '${unit}' in '${token}'.${usual ? ` Write it as '${token.slice(0, -unit.length)}${usual}'.` : ''}`,
      errors,
    );
  }

  // The unit that is not a word: 50%
  const rawUnit = token.match(RE_RAW_UNIT);
  if (rawUnit && CSS_UNITS.has(rawUnit[2])) {
    return {
      type: 'css-unit',
      value: parseFloat(rawUnit[1]),
      unit: rawUnit[2],
      raw: token,
    };
  }

  // Plain number
  if (RE_NUMBER.test(token)) {
    return { type: 'number', value: parseFloat(token), raw: token };
  }

  // Unspaced ratio: 16/10
  if (RE_RATIO.test(token)) {
    return { type: 'ratio', raw: token };
  }

  // Known keyword, or the Tasty merge directive
  if (
    token === '@inherit' ||
    VALUE_KEYWORDS.has(token) ||
    VALUE_KEYWORDS.has(token.toLowerCase())
  ) {
    return { type: 'keyword', value: token };
  }

  // Color keyword: no token syntax, so the keyword itself is the color.
  if (isColorKeyword(token)) {
    return { type: 'color-keyword', raw: token };
  }

  // Unknown token
  return { type: 'unknown', raw: token };
}

function classifyColorToken(token: string, errors: ValueError[]): ValueToken {
  const error = validateColorTokenSyntax(token);
  if (error) return invalid(token, `${error}.`, errors);

  const dot = token.indexOf('.');
  return dot === -1
    ? { type: 'color-token', name: token.slice(1), raw: token }
    : {
        type: 'color-token',
        name: token.slice(1, dot),
        opacity: token.slice(dot + 1),
        raw: token,
      };
}

/**
 * Classify a compound color, `#surface+#dark.04`: color tokens joined by `+`,
 * each with its own opacity, painted left to right. Tasty drops the whole value
 * when a part is not a color token, so that is an error. The token's name is
 * the compound as written, and it has no opacity of its own.
 */
function classifyCompoundColor(
  token: string,
  errors: ValueError[],
): ValueToken {
  for (const layer of token.split('+')) {
    if (!/^#[^#]/.test(layer)) {
      return invalid(
        token,
        `'${token}' is not a compound color: every part joined by '+' must be a color token, such as '#surface+#dark.04'. Write any other mix as 'color-mix(in srgb, #dark 4%, white)'.`,
        errors,
      );
    }
    if (classifyColorToken(layer, errors).type !== 'color-token') {
      return { type: 'unknown', raw: token };
    }
  }

  return { type: 'color-token', name: token.slice(1), raw: token };
}

/** Whether a function gives a color, by its name in lower case. */
export function isColorFunction(name: string): boolean {
  return COLOR_FUNCS.has(name) || TASTY_COLOR_FUNCS.has(name);
}

/** Whether Tasty's parser takes this token for a color. */
export function isColor(token: ValueToken): boolean {
  switch (token.type) {
    case 'color-token':
    case 'color-keyword':
      return true;
    case 'keyword':
      return /^(transparent|currentcolor)$/i.test(token.value);
    case 'custom-prop':
      // `$name` is a color only when the name ends with `-color`.
      return token.name.endsWith('-color');
    case 'css-function': {
      const name = token.name.toLowerCase();
      if (name === 'var') return isColorReference(token.args);
      return isColorFunction(name);
    }
    case 'group-expr':
      // A fallback chain such as `(#accent, #purple)`.
      return token.inner.includes(',') && isColorReference(token.inner);
    default:
      return false;
  }
}

/** Whether a name with an optional fallback, `--accent, #purple`, is a color. */
function isColorReference(reference: string): boolean {
  const [name, fallback] = splitTopLevelCommas(reference);
  if (/^\s*(#|[$-].*-color\s*$)/.test(name)) return true;
  // Any other name is what its fallback is.
  const tokens = flattenTokens(parseValue(fallback ?? ''));
  return tokens.length === 1 && isColor(tokens[0]);
}

/**
 * Whether the inside of parentheses holds what can only be a color. A reference
 * with no `#name` in it, such as `$name-color`, can also be a number, which
 * `calc()` takes, and `light-dark()` is what its arguments are.
 */
function holdsColor(inner: string): boolean {
  return flattenTokens(parseValue(inner)).some((token) => {
    if (token.type === 'css-function' && /^light-dark$/i.test(token.name)) {
      return flattenTokens(parseValue(token.args)).some(isColor);
    }
    return (
      isColor(token) &&
      !('raw' in token && /^(\$|\(\s*\$|var\()[^#]*$/i.test(token.raw))
    );
  });
}

// ============================================================================
// Public API
// ============================================================================

/**
 * Parse a style value string into typed tokens organized by
 * comma-separated groups and slash-separated parts.
 */
export function parseValue(
  src: string,
  opts: ValueParserOptions = {},
): ValueParseResult {
  const errors: ValueError[] = [];

  const code = stripComments(src);
  if (code !== src) {
    errors.push({
      message:
        'Tasty removes a comment inside a value. Write it in the code around the value instead.',
    });
    src = code;
  }

  // Check bracket balance first
  const bracketError = checkBracketBalance(src);
  if (bracketError) {
    errors.push({ message: bracketError });
    return { groups: [], errors };
  }

  const groups: ValueGroup[] = [];
  let currentParts: ValuePart[] = [];
  let currentTokens: ValueToken[] = [];

  const endPart = () => {
    if (currentTokens.length > 0) {
      currentParts.push({ tokens: currentTokens });
      currentTokens = [];
    }
  };

  const endGroup = () => {
    endPart();
    if (currentParts.length > 0) {
      groups.push({ parts: currentParts });
    } else {
      groups.push({ parts: [{ tokens: [] }] });
    }
    currentParts = [];
  };

  for (const token of scanTokens(src)) {
    const value = token.value.trim();
    if (value) currentTokens.push(classifyToken(value, errors, opts));
    if (token.isSlash) endPart();
    if (token.isComma) endGroup();
  }

  // Push final group
  if (
    currentTokens.length > 0 ||
    currentParts.length > 0 ||
    groups.length === 0
  ) {
    endGroup();
  }

  return { groups, errors };
}

/**
 * Extract all tokens of a specific type from a parse result.
 */
export function extractTokensByType<T extends ValueToken['type']>(
  result: ValueParseResult,
  type: T,
): Extract<ValueToken, { type: T }>[] {
  const tokens: Extract<ValueToken, { type: T }>[] = [];
  for (const group of result.groups) {
    for (const part of group.parts) {
      for (const token of part.tokens) {
        if (token.type === type) {
          tokens.push(token as Extract<ValueToken, { type: T }>);
        }
      }
    }
  }
  return tokens;
}

/**
 * Get a flat list of all tokens from a parse result.
 */
export function flattenTokens(result: ValueParseResult): ValueToken[] {
  const tokens: ValueToken[] = [];
  for (const group of result.groups) {
    for (const part of group.parts) {
      tokens.push(...part.tokens);
    }
  }
  return tokens;
}

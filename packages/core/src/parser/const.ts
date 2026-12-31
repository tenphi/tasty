import { readSigns } from './tokenizer';

export const CSS_WIDE_KEYWORDS = new Set([
  'initial',
  'inherit',
  'revert',
  'unset',
  'revert-layer',
  'revert-rule',
]);

export const VALUE_KEYWORDS = new Set([
  'auto',
  'max-content',
  'min-content',
  'fit-content',
  'stretch',
  ...CSS_WIDE_KEYWORDS,
]);

/** A keyword of one browser, such as `-webkit-fill-available`. */
export const RE_VENDOR_KEYWORD = /^-(webkit|moz|ms|o)-[\w-]+$/;

/**
 * Color functions that *derive* a color from other colors. They take no alpha
 * channel, so opacity has to wrap the whole call in `color-mix()` instead of
 * being appended after a slash.
 */
const DERIVED_COLOR_FUNCS_LIST = [
  'color-mix',
  'color-contrast',
  'contrast-color',
  'light-dark',
];

export const DERIVED_COLOR_FUNCS = new Set(DERIVED_COLOR_FUNCS_LIST);

/**
 * Every color function the parser recognizes. The ones outside
 * `DERIVED_COLOR_FUNCS` take channels as arguments, optionally followed by
 * `/ <alpha>` — which is where an opacity suffix writes.
 */
export const COLOR_FUNCS = new Set([
  'rgb',
  'rgba',
  'hsl',
  'hsla',
  'hwb',
  'lab',
  'lch',
  'oklab',
  'oklch',
  'color',
  'device-cmyk',
  'gray',
  ...DERIVED_COLOR_FUNCS_LIST,
]);

/**
 * The one color function CSS also allows to carry non-color values, so its
 * bucket depends on the arguments: `light-dark(#dark, #light)` is a color, while
 * `light-dark(1x, 2x)` is a plain value and has to stay out of the color slot.
 */
export const POLYMORPHIC_COLOR_FUNC = 'light-dark';

/**
 * A function that the browser replaces with a value of any type, such as
 * `var()`, `if()` or a call of a `@function`. Where a color has to be, it is
 * taken for one.
 */
export const RE_ANY_VALUE_FUNC =
  /^(var|light-dark|env|if|attr|inherit|--[^(]+)\(/;

const NAME = String.raw`[\w\u0080-\uffff][\w\u0080-\uffff-]*`;
/** A name after `$`, `$$` or `##`. */
export const RE_NAME = new RegExp(`^${NAME}$`);

/**
 * Read `$$name` or `##name`, which stand for the property name itself, or
 * `$$name(args)`, which calls a custom function. Returns `null` for any other
 * token.
 */
export function readNameToken(
  token: string,
): { name: string; args?: string } | null {
  if (!token.startsWith('$$') && !token.startsWith('##')) return null;

  const open = token.indexOf('(');
  const isCall = token[0] === '$' && open !== -1 && token.endsWith(')');
  const name = isCall ? token.slice(2, open) : token.slice(2);
  if (!RE_NAME.test(name)) return null;

  return isCall ? { name, args: token.slice(open + 1, -1) } : { name };
}

/** A color name that CSS can take in `var(--name-color)`, with its escapes. */
const COLOR_NAME = String.raw`(?:[\w\u0080-\uffff-]|\\.)+`;
/** A `#name` without an opacity suffix. */
export const RE_COLOR_NAME = new RegExp(`^#${COLOR_NAME}$`);
/** The variable of a `#name`, written as CSS. */
export const RE_COLOR_VAR = new RegExp(`^var\\(--${COLOR_NAME}-color\\)$`);

/** An opacity suffix after the dot: digits, or a `$prop` reference. */
const ALPHA_SUFFIX = String.raw`(\$${NAME}|[0-9]+)`;
/** `#current` with an opacity suffix. */
export const RE_CURRENT_ALPHA = new RegExp(`^#current\\.${ALPHA_SUFFIX}$`, 'i');
/** A `#name` with an opacity suffix. */
export const RE_TOKEN_ALPHA = new RegExp(
  `^(#${COLOR_NAME})\\.${ALPHA_SUFFIX}$`,
  'i',
);
/** One operand of a compound color: a `#name`, optionally with an opacity suffix. */
export const RE_COLOR_LAYER = new RegExp(
  `^(#${COLOR_NAME})(?:\\.${ALPHA_SUFFIX})?$`,
  'i',
);

/**
 * Whether a token joins colors with `+`, rightly or not: a `#token` with a `+`,
 * or any other one with a `+#` outside parentheses. Only a string or an escape
 * can have that too: `counter(n)"+#"`, `url(a\)+#b.png)`.
 */
export function isCompound(token: string): boolean {
  if (!token.includes('+')) return false;
  if (token[0] === '#') return true;

  const plus = token.lastIndexOf('+#');
  return (
    plus !== -1 && !/["'\\]/.test(token) && !readSigns(token.slice(0, plus))
  );
}

/**
 * The inside of a fallback in parentheses, `#name, fallback` or
 * `$name, fallback`: captures the name with its sign, and the fallback.
 */
export const RE_FALLBACK = new RegExp(
  String.raw`^(#${COLOR_NAME}|\$${NAME})\s*,\s*(.*)$`,
  's',
);

/**
 * A `$` outside parentheses and quotes. A token that is no `$name` and has one
 * means nothing in CSS.
 */
export const RE_STRAY_SIGN = /^[^("'\\]*\$|\$[^$()"'\\]*$/;

/** A value that is a single `name(args)` call: captures the name and the args. */
export const RE_FUNC_CALL = /^([a-z][a-z0-9-]*)\((.+)\)$/i;

/** JavaScript writes what is left of a sum such as `.1 + .2 - .3` as `5.5e-17`. */
export const NUMBER = String.raw`[+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?`;
export const RE_UNIT_NUM = new RegExp(`^${NUMBER}([a-z][a-z0-9]*)$`);
export const RE_NUMBER = new RegExp(`^${NUMBER}$`);
export const RE_HEX = /^(?:[0-9a-f]{3,4}|[0-9a-f]{6}(?:[0-9a-f]{2})?)$/;
// Matches raw CSS unit values like "8px", "1rem", "0.5em" - captures number and unit separately
export const RE_RAW_UNIT = new RegExp(`^(${NUMBER})([a-z%]+)$`);

const CANONICAL_FUNC_CASE = new Map([
  ['translatex', 'translateX'],
  ['translatey', 'translateY'],
  ['translatez', 'translateZ'],
  ['scalex', 'scaleX'],
  ['scaley', 'scaleY'],
  ['scalez', 'scaleZ'],
  ['rotatex', 'rotateX'],
  ['rotatey', 'rotateY'],
  ['rotatez', 'rotateZ'],
  ['skewx', 'skewX'],
  ['skewy', 'skewY'],
]);

export function canonicalFuncName(lowered: string): string {
  return CANONICAL_FUNC_CASE.get(lowered) ?? lowered;
}

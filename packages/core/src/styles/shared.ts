import type { StyleDetails } from '../parser/types';
import { parseStyle } from '../utils/styles';
import type { StyleValue } from '../utils/styles';
import { checkInDevEnv } from '../utils/warnings';

import { isLength, isUntyped, warnValue } from './read-groups';

/**
 * Resolve a handler's built-in default through the parser.
 *
 * Defaults are written in units (`1x`, `1r`, `1bw`) so a group that names no
 * value matches the boolean form (`padding: 'top'` and `padding: true` both
 * use `1x`) and follows `configure({ units })`. Resolving per call rather than
 * once at module load keeps it current with the configured units; the parser's
 * cache makes the repeat lookups cheap.
 */
export function resolveDefaultValue(value: string): string {
  return parseStyle(value).groups[0]?.values[0] ?? value;
}

/** The words that name a side, each for a group with one value. */
export const DIRECTION_WORDS = { top: 1, right: 1, bottom: 1, left: 1 };

const RE_WORD = /^[a-z-]+$/i;

/**
 * Whether a value is a word that can only be the whole value of a declaration:
 * a CSS-wide keyword, or a word that Tasty doesn't know and prints as written.
 */
export function isKeyword(value: string): boolean {
  // Most values start with a digit, and need no slower test.
  if (value[0] >= '0' && value[0] <= '9') return false;

  return value !== 'auto' && value !== 'normal' && RE_WORD.test(value);
}

/**
 * Whether the sides of a box can't share a shorthand: they differ, and one of
 * them is a keyword that a shorthand can't have next to other values.
 */
export function needsLonghands(sides: string[]): boolean {
  return sides.some((side) => side !== sides[0]) && sides.some(isKeyword);
}

/**
 * The CSS properties that take a number. All the others that a number makes
 * sense for take a length. `numbers-browser.test.ts` compares this with what
 * the browser accepts. A custom property is here because it can hold anything.
 */
const RE_TAKES_NUMBER =
  /^(--|stroke)|(^|webkit-)columns|(^|-)order|adjust|aspect|count|depth|flex$|grid-(area|column|row)(?!-gap)|group|grow|image|initial-letter|limit|line-(clamp|height)|mask-border|opacity|orphans|scale|shrink|tab-size|weight|widows|z-index|zoom/;

/**
 * Gives a number the unit that the CSS property needs, as `style` does in
 * React: `8` is `8px` for `padding-inline`, and stays `8` for `z-index`.
 */
export function withUnit<T>(cssName: string, value: T): T | string {
  return typeof value === 'number' && value && !RE_TAKES_NUMBER.test(cssName)
    ? `${value}px`
    : value;
}

/**
 * The values of a style without the one that is its color, the first of
 * `colors`. A `$name-color` is in both lists, so it would be written twice.
 */
export function valuesBesideColor({
  values,
  colors,
}: Pick<StyleDetails, 'values' | 'colors'>): string[] {
  const [color] = colors;

  return values.includes(color)
    ? values.filter((value) => value !== color)
    : values;
}

/** Whether it is a resolved `$name`: `var(--name)` or `var(--name, …)`. */
function isReference(value: string): boolean {
  return value.startsWith('var(') && !isLength(value);
}

const LINE_WIDTHS = { thin: 0, medium: 0, thick: 0 };
const LINE_STYLES = {
  none: 1,
  hidden: 1,
  dotted: 1,
  dashed: 1,
  solid: 1,
  double: 1,
  groove: 1,
  ridge: 1,
  inset: 1,
  outset: 1,
};
/** The words of a `<line-width> <line-style> <line-color>` shorthand. */
export const LINE_WORDS = { ...LINE_WIDTHS, ...LINE_STYLES };

/** Whether a word is a line style. `auto` is one only in `outline`. */
function isLineStyle(mod: string): boolean {
  return mod in LINE_STYLES || mod === 'auto';
}

/** A line of `border` or `outline`. */
export interface Line {
  width: string;
  style: string;
  color: string;
}

/**
 * The value of a line for `readGroups()`. It needs no other default, because
 * `readLine()` fills in what a group leaves out.
 */
export function lineValue(value: StyleValue, width: string): StyleValue {
  return value === true ? width : value === 0 ? '0' : value;
}

/**
 * Read a `<line-width> <line-style> <line-color>` shorthand (`border`,
 * `outline`), and take what is missing from `base`, then from `defaults`. The
 * default width is in Tasty syntax, so it follows `configure({ units })`.
 *
 * The parser can't type a reference, nor a function such as `if()`. So these
 * fill the slots that are still free, in the order of the shorthand: the width,
 * if no word or length gives it, then the style, then the color. Only a
 * reference can be a style. A `$name-color` is a color for the parser already.
 *
 * `input` is the whole value of the style, for the warning.
 */
export function readLine(
  name: string,
  input: StyleValue,
  part: Pick<StyleDetails, 'mods' | 'values' | 'colors'>,
  defaults: Line,
  base: Partial<Line> = {},
): Partial<Line> & { css: string } {
  const { mods, colors } = part;
  const values = valuesBesideColor(part);
  let [color] = colors;
  let style: string | undefined;
  let widthWord: string | undefined;

  for (const mod of mods) {
    if (isLineStyle(mod)) style ??= mod;
    else if (mod in LINE_WIDTHS) widthWord ??= mod;
  }

  let widthIndex = 0;
  if (values.length > 1 || widthWord) {
    widthIndex = values.findIndex(isLength);
    if (widthIndex < 0 && !widthWord) widthIndex = 0;
  }

  const widthValue = values[widthIndex];
  let hasExtra = false;

  for (let i = 0; i < values.length; i++) {
    if (i === widthIndex) continue;

    if (!style && isReference(values[i])) style = values[i];
    else if (!color && isUntyped(values[i])) color = values[i];
    else hasExtra = true;
  }

  // A keyword is the whole line, so it has no width, style or color of its own.
  const isWhole = widthValue !== undefined && isKeyword(widthValue);

  checkInDevEnv(() => {
    const lineWords = mods.filter(
      (mod) => mod in LINE_WIDTHS || isLineStyle(mod),
    );
    const styles = lineWords.filter(isLineStyle).length;
    const widths = lineWords.length - styles + (widthValue ? 1 : 0);

    if (isWhole && (lineWords.length || colors.length || values.length > 1)) {
      warnValue(name, input, `"${widthValue}" can only be the whole line.`);
    } else if (hasExtra || widths > 1 || styles > 1) {
      warnValue(
        name,
        input,
        'this style takes one width, one line style and one color. The rest is ignored.' +
          (name === 'border' && values.length > 2
            ? ' For one side, write its name: "1bw bottom".'
            : ''),
      );
    }
  });

  if (isWhole) return { css: widthValue };

  const width =
    widthValue ??
    widthWord ??
    base.width ??
    resolveDefaultValue(defaults.width);
  style ??= base.style ?? defaults.style;
  color ??= base.color ?? defaults.color;

  return { width, style, color, css: `${width} ${style} ${color}` };
}

import type { StyleDetails } from '../parser/types';
import { parseStyle } from '../utils/styles';
import { checkInDevBuild, warnOnceDev } from '../utils/warnings';

import { warnValue } from './read-groups';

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
  return RE_WORD.test(value) && value !== 'auto' && value !== 'normal';
}

/**
 * Whether the sides of a box can't share a shorthand: they differ, and one of
 * them is a keyword that a shorthand can't have next to other values.
 */
export function needsLonghands(sides: string[]): boolean {
  return sides.some(isKeyword) && sides.some((side) => side !== sides[0]);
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

/** A resolved custom-property reference, i.e. `var(--name)` or `var(--name, …)`. */
const RE_VAR_REFERENCE = /^var\(/;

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

/** A line of `border` or `outline`. */
export interface Line {
  css: string;
  style: string;
  color: string;
}

/**
 * Read a `<line-width> <line-style> <line-color>` shorthand (`border`,
 * `outline`), with the defaults for what is missing.
 *
 * The parser cannot type a reference, so it buckets `$name` as a plain value and
 * the handler has to place it. A reference fills the first slot still free, in
 * shorthand order: the width takes `values[0]`, then the style, then the color.
 * The style would otherwise arrive as a keyword (`solid`, `dashed`, …) that a
 * reference has no way to match, and the color as `#name` — the `$name-color`
 * form the parser buckets as a color exists to reference a raw CSS custom
 * property, not as the way colors are written, so a reference should not reach
 * for the color slot until the style slot is taken.
 *
 * Lengths are left alone: a second length is not valid in these shorthands, and
 * promoting one would emit an invalid declaration instead of ignoring an extra
 * value.
 */
export function readLine(
  name: string,
  input: string,
  part: Pick<StyleDetails, 'mods' | 'values' | 'colors'>,
  defaultWidth: string,
  defaultColor: string,
): Line {
  const { mods, colors } = part;
  const values = valuesBesideColor(part);
  const spare = values.slice(1).filter((value) => RE_VAR_REFERENCE.test(value));

  const width =
    values[0] ??
    mods.find((mod) => mod in LINE_WIDTHS) ??
    // The same as for `true`, so `'dotted left'` follows the unit.
    resolveDefaultValue(defaultWidth);
  const style =
    mods.find((mod) => mod in LINE_STYLES) ?? spare.shift() ?? 'solid';
  const color = colors[0] ?? spare.shift() ?? defaultColor;

  checkInDevBuild(() => {
    if (
      spare.length ||
      values.slice(1).some((value) => !RE_VAR_REFERENCE.test(value)) ||
      mods.filter((mod) => mod in LINE_STYLES).length > 1
    ) {
      warnValue(
        name,
        input,
        'this style takes one width, one line style and one color. The rest is ignored.',
      );
    }
  });

  return {
    css:
      values.length === 1 && !colors.length && isKeyword(width)
        ? width
        : `${width} ${style} ${color}`,
    style,
    color,
  };
}

/** A resolved custom-property reference anywhere in a token. */
const RE_HAS_VAR_REFERENCE = /var\(/;

/**
 * Reject a custom-property reference used where a *token name* is expected.
 *
 * `preset` and `transition` take the name of a design token (`t3`, `fill`) and
 * interpolate it into a CSS custom property — `var(--t3-font-size)`. A reference
 * substituted into that position builds `var(--var(--x)-font-size)`, which is not
 * a valid custom-property name, so the browser drops the declaration and the
 * style silently does nothing. The DSL has no way to indirect a token name
 * through a custom property: the name is needed at build time, and a reference
 * only resolves in the browser.
 *
 * Returns true (warning once per value in dev) so the caller can fall back
 * instead of emitting a declaration that cannot work.
 */
export function isTokenNameReference(property: string, name: string): boolean {
  if (!RE_HAS_VAR_REFERENCE.test(name)) return false;

  warnOnceDev(
    `token-name-reference:${property}:${name}`,
    `${property}="${name}": a custom property cannot name a token. The name is ` +
      `interpolated into a CSS custom property at build time, so a reference ` +
      `would build an unusable name. It is ignored.`,
  );

  return true;
}

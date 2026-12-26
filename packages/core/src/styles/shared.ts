import { CSS_WIDE_KEYWORDS } from '../parser/const';
import type { StyleDetails } from '../parser/types';
import { parseStyle } from '../utils/styles';
import { warnOnceDev } from '../utils/warnings';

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

/**
 * If the group contains exactly one value that is a CSS-wide keyword
 * and no colors, return the keyword. Otherwise null.
 *
 * Direction mods (top/right/bottom/left) may coexist with the keyword
 * for directional application like `padding="inherit top"`.
 */
export function extractCSSWideKeyword(
  group: Pick<StyleDetails, 'values' | 'colors'>,
): string | null {
  if (group.values.length !== 1 || group.colors.length > 0) return null;
  return CSS_WIDE_KEYWORDS.has(group.values[0]) ? group.values[0] : null;
}

/**
 * Whether the sides of a box can't share a shorthand: they differ, and one of
 * them is a CSS-wide keyword, which is valid only as the whole value of a
 * declaration.
 */
export function needsLonghands(sides: string[]): boolean {
  return sides.some(
    (side) =>
      CSS_WIDE_KEYWORDS.has(side) && sides.some((other) => other !== side),
  );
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
 * `false` sets nothing, exactly as `null` does: it is how a state map says a
 * state writes no declaration. Only `true` stands for a value.
 */
export function isUnset(
  value: string | number | boolean | undefined,
): value is undefined | false {
  return value == null || value === false;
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

/**
 * Assign custom-property references to the style and color slots of a
 * `<line-width> <line-style> <line-color>` shorthand (`border`, `outline`).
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
 * value. Callers supply their own slot defaults.
 */
export function assignLineSlots(
  values: string[],
  styleKeyword: string | undefined,
  colorToken: string | undefined,
): { style: string | undefined; color: string | undefined } {
  if (styleKeyword && colorToken) {
    return { style: styleKeyword, color: colorToken };
  }

  const spare = values.slice(1).filter((value) => RE_VAR_REFERENCE.test(value));

  return {
    style: styleKeyword || spare.shift(),
    color: colorToken || spare.shift(),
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

/**
 * Report a comma group that names direction modifiers together with more values
 * than the group can use.
 *
 * The parser buckets values and modifiers into separate arrays per comma group,
 * so `padding: '2x 4x top right'`, `padding: '2x top 4x right'` and
 * `padding: 'top 2x right 4x'` all reach a handler identically — the pairing a
 * reader infers from source order does not survive parsing. Such a group
 * therefore carries a single value, applied to every direction it names.
 *
 * `maxValues` is 2 only for a span modifier (`inset: '2x 4x bottom dock'`),
 * where the second value insets the sides the dock spans.
 *
 * Callers must guard on the count themselves so the valid path costs one integer
 * comparison; everything expensive happens here, on the misuse path only.
 */
export function warnExtraGroupValues(
  property: string,
  input: string,
  maxValues: 1 | 2,
  directionExamples: readonly [string, string] = ['top', 'right'],
): void {
  const message =
    maxValues === 2
      ? `${property}="${input}": with a span modifier a group takes at most two ` +
        `values — one for the named edge and one for the spanned sides. ` +
        `The extra values are ignored.`
      : `${property}="${input}": a group that names directions takes a single ` +
        `value, applied to every direction it names. The extra values are ` +
        `ignored — use comma-separated groups instead, ` +
        `e.g. ${property}="2x ${directionExamples[0]}, 4x ${directionExamples[1]}".`;

  warnOnceDev(`extra-values:${property}:${input}`, message);
}

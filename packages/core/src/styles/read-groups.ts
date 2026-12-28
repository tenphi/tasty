import { CSS_WIDE_KEYWORDS, RE_NUMBER } from '../parser/const';
import type { StyleDetails } from '../parser/types';
import {
  RE_SPACED_COMPOUND,
  parseStyle,
  warnExtraColors,
} from '../utils/styles';
import type { StyleValue } from '../utils/styles';
import { checkInDevBuild, warnOnceInDevBuild } from '../utils/warnings';

/**
 * What a style reads in its value. Everything else in it is a mistake: a word
 * that the style doesn't know, a separator, a value too many.
 */
export interface ValueSyntax {
  /**
   * The value that `true` stands for. A group of known words without a value,
   * such as `top`, gets it too.
   */
  default?: string;
  /** How many values a group has. A style that counts them itself leaves it out. */
  values?: number;
  /** How many colors a group has. */
  colors?: number;
  /**
   * The words that the style knows, each with the number of values that a group
   * with it has. With `0`, the word is the value itself, such as `round`.
   */
  words?: Readonly<Record<string, number>>;
  /** What a comma starts: a group for some of the sides, or a layer. */
  groups?: 'sides' | 'layers';
  /** Whether a slash starts a second part. */
  hasParts?: boolean;
  /** The style writes other properties, so none can take an unknown word. */
  isMacro?: boolean;
}

/**
 * `(1x + 2x) / 2` splits into a value and a number, which is no length. Nothing
 * right can be made of it.
 */
function isDivided({ parts }: Pick<StyleDetails, 'parts'>): boolean {
  return parts.some(
    ({ all }, i) =>
      i > 0 &&
      all.length === 1 &&
      RE_NUMBER.test(all[0]) &&
      Number(all[0]) !== 0,
  );
}

/**
 * The groups of a value that have a meaning for a style, and none for a style
 * without a value. The default stands in only where the author gave no value:
 *
 * - A group of known words gets the default.
 * - An unknown word next to a value is ignored.
 * - A group with nothing but an unknown word is left out. As the whole value, it
 *   becomes the value: the browser may know it, and drops it otherwise.
 */
export function readGroups(
  name: string,
  value: StyleValue,
  syntax: ValueSyntax,
): StyleDetails[] {
  if (value == null || value === false) return [];

  const text =
    value === true
      ? (syntax.default ?? '')
      : typeof value === 'number'
        ? `${value}px`
        : value;
  const { groups } = parseStyle(text);

  checkInDevBuild(() => checkGroups(name, text, groups, syntax));

  const result: StyleDetails[] = [];

  for (const group of groups) {
    const { mods, values, colors, all } = group;

    if (!all.length || (!syntax.hasParts && isDivided(group))) continue;

    if (values.length || mods.some((mod) => syntax.words?.[mod] === 0)) {
      result.push(group);
    } else if (
      colors.length ? syntax.colors : mods.every((mod) => syntax.words?.[mod])
    ) {
      result.push(
        syntax.default
          ? { ...group, values: parseStyle(syntax.default).groups[0].values }
          : group,
      );
    } else if (
      groups.length === 1 &&
      all.length === 1 &&
      mods.length &&
      !syntax.isMacro
    ) {
      result.push({ ...group, mods: [], values: all });
    }
  }

  return result;
}

export const quote = (words: string[]): string =>
  words.map((word) => `"${word}"`).join(', ');

const RE_DIRECTION = /^(top|right|bottom|left|start|end)$/;
const RE_MATH = /^[-+*]$|^[\d.(].*[-+*/]/;

/** Warns about the first thing in a value that the style doesn't read. */
function checkGroups(
  name: string,
  value: string,
  groups: StyleDetails[],
  syntax: ValueSyntax,
): void {
  // The parser warns about this one.
  if (RE_SPACED_COMPOUND.test(value)) return;

  for (let i = 0; i < groups.length; i++) {
    const problem = findProblem(name, groups[i], i, groups.length, syntax);
    if (!problem) continue;

    warnValue(name, value, problem);
    return;
  }
  for (const group of groups) {
    if (syntax.colors === 1) warnExtraColors(group);
  }
}

/** Warns about a value with the name of its style, `padding-top` as `paddingTop`. */
export function warnValue(name: string, value: string, problem: string): void {
  const key = styleKey(name);

  warnOnceInDevBuild(`value:${key}:${value}`, `${key}="${value}": ${problem}`);
}

function styleKey(name: string): string {
  return name.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());
}

function findProblem(
  name: string,
  { mods, values, colors, all, parts }: StyleDetails,
  index: number,
  count: number,
  {
    words = {},
    values: maxValues,
    colors: maxColors = 0,
    ...syntax
  }: ValueSyntax,
): string | undefined {
  // An empty group, or one that the parser emptied with a warning of its own.
  if (!all.length) return;

  const isDirected = mods.some((mod) => RE_DIRECTION.test(mod));

  if (count > 1 && !syntax.groups) {
    return 'this style reads no comma. What is after it is ignored.';
  }
  // `fade` has nothing to give the other sides, so each of its groups names some.
  if (
    syntax.groups === 'sides' &&
    (index > 0 || (syntax.isMacro && count > 1)) &&
    !isDirected &&
    !CSS_WIDE_KEYWORDS.has(all[0])
  ) {
    const direction = Object.keys(words)[0];
    return (
      `the group after a comma needs a direction, such as "2x ${direction}". ` +
      'A decimal number has a dot: "1.5x".'
    );
  }
  if (parts.length > (syntax.hasParts ? 2 : 1)) {
    return !syntax.hasParts && isDivided({ parts })
      ? 'it is ignored. Put the whole math in parentheses, such as ' +
          '"((1x + 2x) / 2)".'
      : `this style reads ${syntax.hasParts ? 'one' : 'no'} slash. Write a space instead.`;
  }

  const unknown = mods.filter((mod) => words[mod] === undefined);
  if (unknown.some((word) => RE_MATH.test(word))) {
    return 'write math in parentheses, with spaces, such as "(2x - 1px)".';
  }
  if (unknown.length) {
    const known = quote(Object.keys(words));
    return (
      `this style doesn't know ${quote(unknown)}.` +
      (known ? ` Its words are ${known}.` : '')
    );
  }
  if (!maxColors && colors.some((color) => !values.includes(color))) {
    return 'this style takes no color.';
  }
  if (maxColors > 1 && colors.length > maxColors) {
    return `this style takes at most ${maxColors} colors.`;
  }
  if (mods.includes('dock') && !isDirected) {
    return '"dock" needs a side, such as "bottom dock".';
  }
  if (maxValues === undefined) return;

  const own = mods.find((mod) => words[mod] === 0);
  const max = own
    ? 0
    : mods.length
      ? Math.max(...mods.map((mod) => words[mod]))
      : maxValues;
  const extra = values.filter((item) => !maxColors || !colors.includes(item));
  if (extra.length <= max) return;

  if (own) return `write "${own}" without a value.`;
  if (mods.includes('dock')) {
    return (
      'with a span modifier a group takes at most two values — one for the ' +
      'named edge and one for the spanned sides. The extra values are ignored.'
    );
  }
  if (max === 1 && isDirected) {
    const [first, second] = Object.keys(words);
    return (
      'a group that names directions takes a single value, applied to every ' +
      'direction it names. The extra values are ignored — use ' +
      `comma-separated groups instead, e.g. ${styleKey(name)}="2x ${first}, 4x ${second}".`
    );
  }
  return `takes at most ${max} value${max > 1 ? 's' : ''}. The extra values are ignored.`;
}

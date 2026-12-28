import { CSS_WIDE_KEYWORDS, RE_NUMBER } from '../parser/const';
import type { StyleDetails } from '../parser/types';
import {
  RE_SPACED_COMPOUND,
  parseStyle,
  warnExtraColors,
} from '../utils/styles';
import type { StyleValue } from '../utils/styles';
import { checkInDevEnv, warnOnceInDevBuild } from '../utils/warnings';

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
  /**
   * How many values a group has, on each side of a slash. A style that counts
   * them itself leaves it out.
   */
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
  /**
   * What a slash starts: a part of another kind, such as the offset of
   * `outline`, or the same values for the vertical axis, as in `radius`.
   */
  slash?: 'part' | 'axis';
  /** The style writes other properties, so none can take an unknown word. */
  isMacro?: boolean;
}

/**
 * `(1x + 2x) / 2` splits into a value and a number, which is no length. Nothing
 * right can be made of it.
 */
function isDivided({ parts }: Pick<StyleDetails, 'parts'>): boolean {
  return (
    parts.length > 1 &&
    parts.some(
      ({ all }, i) =>
        i > 0 &&
        all.length === 1 &&
        RE_NUMBER.test(all[0]) &&
        Number(all[0]) !== 0,
    )
  );
}

/**
 * Whether a group has a value, and only what the style takes. There is nothing
 * to add to it, and nothing to warn about.
 */
function isComplete(
  { mods, values, colors, parts }: StyleDetails,
  { words = {}, values: maxValues = 1, colors: maxColors = 0 }: ValueSyntax,
): boolean {
  const count = values.length;

  return (
    parts.length === 1 &&
    count > 0 &&
    count <= maxValues &&
    colors.length <= maxColors &&
    // `dock` needs another word.
    mods.every((mod) => mod !== 'dock' && count <= words[mod])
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

  if (groups.length === 1 && isComplete(groups[0], syntax)) return groups;

  checkGroups(name, text, groups, syntax);

  const result: StyleDetails[] = [];

  for (const group of groups) {
    const { mods, values, colors, all } = group;

    if (!all.length || (syntax.slash !== 'part' && isDivided(group))) continue;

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

/** Warns about a value with the name of its style, `padding-top` as `paddingTop`. */
export function warnValue(name: string, value: string, problem: string): void {
  checkInDevEnv(() => {
    const key = name.replace(/-(\w)/g, (_, letter: string) =>
      letter.toUpperCase(),
    );
    warnOnceInDevBuild(
      `value:${key}:${value}`,
      `${key}="${value}": ${problem}`,
    );
  });
}

/**
 * Warns about the first thing in a value that the style doesn't read. All of it
 * is in one closure: a bundler drops that, and would keep a function next to it.
 */
function checkGroups(
  name: string,
  value: string,
  groups: StyleDetails[],
  syntax: ValueSyntax,
): void {
  checkInDevEnv(() => {
    // The parser warns about this one.
    if (RE_SPACED_COMPOUND.test(value)) return;

    const { words = {}, colors: maxColors = 0, slash } = syntax;
    const quote = (list: string[]) =>
      list.map((word) => `"${word}"`).join(', ');
    const problemOf = (
      { mods, values, colors, all, parts }: StyleDetails,
      index: number,
    ): string | undefined => {
      // An empty group, or one that the parser emptied with a warning of its own.
      if (!all.length) return;

      const [firstWord, secondWord] = Object.keys(words);
      const isDirected = mods.some((mod) =>
        /^(top|right|bottom|left|start|end)$/.test(mod),
      );

      if (groups.length > 1 && !syntax.groups) {
        return 'this style reads no comma. What is after it is ignored.';
      }
      // `fade` has nothing to give the other sides, so each of its groups names
      // some.
      if (
        syntax.groups === 'sides' &&
        (index > 0 || (syntax.isMacro && groups.length > 1)) &&
        !isDirected &&
        !CSS_WIDE_KEYWORDS.has(all[0])
      ) {
        return (
          'the group after a comma needs a direction, such as ' +
          `"2x ${firstWord}". A decimal number has a dot: "1.5x".`
        );
      }
      if (slash && parts.length > 2) {
        return 'this style reads one slash. What is after the second is ignored.';
      }
      if (slash !== 'part' && isDivided({ parts })) {
        return (
          'it is ignored. Put the whole math in parentheses, such as ' +
          '"((1x + 2x) / 2)".'
        );
      }
      if (!slash && parts.length > 1) {
        return 'this style reads no slash. Write a space instead.';
      }

      const unknown = mods.filter((mod) => words[mod] === undefined);
      if (slash && unknown.some((word) => word.includes('/'))) {
        return 'write spaces around the slash.';
      }
      if (unknown.some((word) => /^[-+*]$|^[\d.(].*[-+*/]/.test(word))) {
        return 'write math in parentheses, with spaces, such as "(2x - 1px)".';
      }
      if (unknown.length) {
        return (
          `this style doesn't know ${quote(unknown)}.` +
          (firstWord ? ` Its words are ${quote(Object.keys(words))}.` : '')
        );
      }
      if (
        slash === 'axis' &&
        parts.length > 1 &&
        (mods.length || values.some((item) => CSS_WIDE_KEYWORDS.has(item)))
      ) {
        return 'a slash stands only between lengths, such as "1r / 2r".';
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
      if (syntax.values === undefined) return;

      const own = mods.find((mod) => words[mod] === 0);
      const max = own
        ? 0
        : mods.length
          ? Math.max(...mods.map((mod) => words[mod]))
          : syntax.values;
      const isTooMany = parts.some(
        (part) =>
          part.values.filter((item) => !maxColors || !colors.includes(item))
            .length > max,
      );
      if (!isTooMany) return;

      if (own) return `write "${own}" without a value.`;
      if (mods.includes('dock')) {
        return (
          'a group with "dock" takes at most two values: one for the side it ' +
          'names, and one for the sides next to it. The extra values are ignored.'
        );
      }
      if (syntax.groups && isDirected) {
        return (
          'a group with a direction takes one value. The extra values are ' +
          'ignored. Write comma-separated groups, such as ' +
          `"2x ${firstWord}, 4x ${secondWord}".`
        );
      }
      return `takes at most ${max} value${max > 1 ? 's' : ''}. The extra values are ignored.`;
    };

    for (let i = 0; i < groups.length; i++) {
      const problem = problemOf(groups[i], i);
      if (problem) return warnValue(name, value, problem);
    }
    if (maxColors === 1) groups.forEach(warnExtraColors);
  });
}

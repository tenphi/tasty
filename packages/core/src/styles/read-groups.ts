import {
  CSS_WIDE_KEYWORDS,
  RE_NUMBER,
  RE_VENDOR_KEYWORD,
  VALUE_KEYWORDS,
} from '../parser/const';
import type { StyleDetails } from '../parser/types';
import { dropVendorPrefix } from '../utils/string';
import { getGlobalParser, isSpacedCompound, parseStyle } from '../utils/styles';
import type { StyleValue } from '../utils/styles';
import {
  checkInDevBuild,
  checkInDevEnv,
  warnOnceInDevBuild,
} from '../utils/warnings';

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
   * What a slash starts: the same values for the vertical axis, as in `radius`,
   * or one value of another kind, which this names.
   */
  slash?: 'axis' | 'offset' | 'number of lines';
  /** The style writes other properties, so none can take an unknown word. */
  isMacro?: boolean;
}

const RE_LENGTH =
  /^[-+]?\.?\d\S*$|^(calc|min|max|clamp|round|mod|rem|abs|hypot)\(/;

/**
 * Whether a value can only be a length: a number, a function of math, or what a
 * unit stands for, such as `var(--gap)`.
 */
export function isLength(value: string): boolean {
  return (
    RE_LENGTH.test(value) ||
    Object.values(getGlobalParser().getUnits()!).includes(value)
  );
}

/**
 * Whether only the browser knows what a value is: a `$name`, or a function such
 * as `if()` or `attr()`. It can be the color of a style.
 */
export function isUntyped(value: string): boolean {
  return value.endsWith(')') && !isLength(value);
}

/** Whether a value is a number without a unit, which is no length. */
export function isBareNumber(value: string): boolean {
  return RE_NUMBER.test(value) && Number(value) !== 0;
}

/**
 * `(1x + 2x) / 2` splits into a value and a number. Nothing right can be made of
 * it.
 */
function isDivided(
  { parts }: Pick<StyleDetails, 'parts'>,
  { slash }: ValueSyntax,
): boolean {
  return (
    (!slash || slash === 'axis') &&
    parts.some(
      ({ all }, i) => i > 0 && all.length === 1 && isBareNumber(all[0]),
    )
  );
}

/**
 * Whether a group has a value, and only what the style takes. There is nothing
 * to add to it.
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

  checkGroups(name, text, groups, syntax);

  if (groups.length === 1 && isComplete(groups[0], syntax)) return groups;

  const result: StyleDetails[] = [];

  for (const group of groups) {
    const { mods, values, colors, all } = group;

    if (!all.length || isDivided(group, syntax)) continue;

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

/**
 * Warns about a value with the name of its style, `padding-top` as `paddingTop`.
 * Takes the whole value as it is written: a value has only its first warning.
 */
export function warnValue(
  name: string,
  value: StyleValue,
  problem: string,
): void {
  checkInDevEnv(() => {
    // A token keeps its name.
    const key = /^[$#]/.test(name) ? name : dropVendorPrefix(name);
    warnOnceInDevBuild(
      `value:${key}:${value}`,
      `${key}="${value}": ` +
        // It can be the reason for the problem.
        (/!\s*important/i.test(`${value}`)
          ? 'write it without "!important".'
          : problem),
    );
  });
}

/**
 * Warns about a font name with a number outside of quotes. A name can't start
 * with a digit, so the browser drops the whole value.
 */
export function checkFontNames(name: string, value: StyleValue): void {
  checkInDevEnv(() => {
    const { groups } = parseStyle(value);
    if (groups.some(({ all }) => all.some((word) => /^[.\d]/.test(word)))) {
      warnValue(
        name,
        value,
        'this style takes names of fonts. Quote a name with a number in it, ' +
          `such as '"Source Sans 3"'. A size goes in "preset" or "fontSize".`,
      );
    }
  });
}

/**
 * What is wrong with values such as `--gap`, which `$$gap` gives. Only styles
 * that take the name of a property, such as `transition`, can have one.
 */
export function describePropertyName(values: string[]): string | undefined {
  return checkInDevBuild(() => {
    const name = values.find((item) => /^--[^(]+$/.test(item))?.slice(2);
    if (!name) return;

    const color = name.replace(/-color$/, '');
    const token = color === name ? `$${name}` : `#${color}`;
    return `"--${name}" is the name of a property. For its value, write "${token}".`;
  });
}

/** What is wrong with a value that has more colors than its style takes. */
export function describeExtraColors(max: number): string | undefined {
  return checkInDevBuild(() =>
    max > 1
      ? `this style takes at most ${max} colors.`
      : 'this style takes one color. To paint a color over another one, ' +
        'join them with a plus: "#surface+#dark.04".',
  );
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
    // `2*(1x + 2x)`, which only a function of math can take. The parser warns
    // about `2*(1x+2x)`.
    const isProduct = (item: string) =>
      /^[-+\d.]+[a-z%]*[*/](?!.*[(\s][\d.]+[a-z%]*[-+])/.test(item);
    const isKeyword = (item: string) =>
      VALUE_KEYWORDS.has(item) || RE_VENDOR_KEYWORD.test(item);

    // Most values are right, and need only these tests.
    if (
      groups.length === 1 &&
      isComplete(groups[0], syntax) &&
      !groups[0].values.some(
        (item) =>
          isBareNumber(item) ||
          isKeyword(item) ||
          isProduct(item) ||
          item.startsWith('--'),
      )
    ) {
      return;
    }
    // The parser warns about this one.
    if (isSpacedCompound(value)) return;

    const { words = {}, colors: maxColors = 0, slash } = syntax;
    const quote = (list: string[]) =>
      list.map((word) => `"${word}"`).join(', ');
    const itsWords = () => {
      // Its only word is `normal`, and what it gets instead is a direction.
      if (name === 'gap') {
        return ' Write the space between rows, then between columns: "2x 1x".';
      }
      const list = Object.keys(words);
      return list.length
        ? ` Its ${list.length > 1 ? 'words are' : 'only word is'} ${quote(list)}.`
        : '';
    };
    const isSize = /width|height|-size/.test(name);
    /** The style for one limit of this size: `maxWidth` for `width`. */
    const limitStyle = (limit: 'min' | 'max') =>
      `\`${dropVendorPrefix(`${limit}-${name.replace(/^(min|max)-/, '')}`)}\``;
    /** Whether the style takes a keyword such as `auto` or `max-content`. */
    const takes = (keyword: string) =>
      isSize
        ? keyword !== 'auto' || !name.startsWith('max')
        : keyword === 'auto' &&
          /(?<!scroll)margin|inset|scrollpadding|^(top|right|bottom|left|outline|scrollbar)$/i.test(
            name,
          );
    const problemOf = (
      { mods, values, colors, all, parts }: StyleDetails,
      index: number,
    ): string | undefined => {
      // An empty group, or one that the parser emptied with a warning of its own.
      if (!all.length) return;

      const property = describePropertyName(values);
      if (property) return property;

      const [firstWord, secondWord] = Object.keys(words);
      const isDirected = mods.some((mod) =>
        /^(top|right|bottom|left|start|end)$/.test(mod),
      );

      if (
        isSize &&
        (groups.length > 1 || values.length > 1) &&
        mods.some((mod) => mod === 'min' || mod === 'max')
      ) {
        return (
          'a limit next to another value goes in its own style: ' +
          `${limitStyle('min')} or ${limitStyle('max')}.`
        );
      }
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
          `${syntax.isMacro ? 'with a comma, each group' : 'the group after a comma'} ` +
          `needs a direction, such as "2x ${firstWord}". ` +
          'A decimal number has a dot: "1.5x".'
        );
      }
      if (slash && parts.length > 2) {
        return 'this style reads one slash. What is after the second is ignored.';
      }
      if (isDivided({ parts }, syntax)) {
        return (
          'it is ignored. Put the whole math in parentheses, such as ' +
          '"((1x + 2x) / 2)".'
        );
      }
      if (!slash && parts.length > 1) {
        return 'this style reads no slash. Write a space instead.';
      }
      if (
        slash &&
        slash !== 'axis' &&
        parts.length > 1 &&
        (parts[1].all.length > 1 ||
          !parts[1].values.length ||
          parts[1].values[0] === 'auto')
      ) {
        return `only the ${slash} goes after the slash.`;
      }

      const unknown = mods.filter((mod) => words[mod] === undefined);
      if (slash && unknown.includes('/')) {
        return 'a value is missing next to the slash.';
      }
      if (slash && unknown.some((word) => word.includes('/'))) {
        return 'write spaces around the slash.';
      }
      if (
        unknown.some((word) => /^[-+*]$|^[\d.(].*[-+*/]|\)[-+*/]/.test(word)) ||
        values.some(isProduct)
      ) {
        return 'write math in parentheses, with spaces, such as "(2x - 1px)".';
      }
      if (unknown.length) {
        const advice =
          !unknown.includes('none') || !syntax.values
            ? itsWords()
            : isSize
              ? ` Write "auto": only ${limitStyle('max')} takes "none".`
              : ' Write "0", or false for no value.';
        return `this style doesn't know ${quote(unknown)}.${advice}`;
      }
      const wideKeyword = values.find((item) => CSS_WIDE_KEYWORDS.has(item));
      const keyword = values.find(
        (item) =>
          isKeyword(item) && !CSS_WIDE_KEYWORDS.has(item) && !takes(item),
      );
      if (keyword) {
        return `this style doesn't take "${keyword}".${itsWords()}`;
      }
      const own = mods.find((mod) => words[mod] === 0);
      const isLayer = syntax.groups === 'layers';
      const whole = (isLayer && own) || wideKeyword;
      if (
        whole &&
        (syntax.isMacro || isLayer) &&
        (groups.length > 1 || all.length > 1)
      ) {
        return `"${whole}" can only be the whole value.`;
      }
      if (
        slash === 'axis' &&
        parts.length > 1 &&
        (mods.length || wideKeyword)
      ) {
        return 'a slash stands only between lengths, such as "1r / 2r".';
      }
      if (!maxColors && colors.some((color) => !values.includes(color))) {
        return 'this style takes no color.';
      }
      if (maxColors && colors.length > maxColors) {
        return describeExtraColors(maxColors);
      }
      if (mods.includes('dock') && !isDirected) {
        return '"dock" needs a side, such as "bottom dock".';
      }
      if (syntax.values === undefined) return;

      // In `gap`, `normal` is one of two values.
      const max = own
        ? Number(name === 'gap')
        : mods.length
          ? Math.max(...mods.map((mod) => words[mod]))
          : syntax.values;
      const isTooMany = parts.some((part) => {
        const lengths = part.values.filter(
          (item) => !maxColors || !colors.includes(item),
        );
        // One of them can be the color.
        const hasColor =
          maxColors === 1 && !colors.length && lengths.some(isUntyped);
        return lengths.length > max + (hasColor ? 1 : 0);
      });
      if (!isTooMany) return;

      if (own && !max) return `write "${own}" without a value.`;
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
      const most = own ? syntax.values : max;
      return `takes at most ${most} value${most > 1 ? 's' : ''}. The extra values are ignored.`;
    };

    for (let i = 0; i < groups.length; i++) {
      const problem = problemOf(groups[i], i);
      if (problem) return warnValue(name, value, problem);
    }
    // `textOverflow` and `scrollbar` have no length.
    if (
      slash !== 'number of lines' &&
      name !== 'scrollbar' &&
      groups.some(({ values }) => values.some(isBareNumber))
    ) {
      warnValue(name, value, 'a number needs a unit, such as "16px" or "2x".');
    }
  });
}

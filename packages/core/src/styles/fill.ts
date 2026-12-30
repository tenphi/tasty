import type { ProcessedStyle } from '../parser/types';
import { firstColorOf, isSpacedCompound, parseStyle } from '../utils/styles';
import type { StyleValue } from '../utils/styles';
import { checkInDevEnv, warnOnceInDevBuild } from '../utils/warnings';

import { createHandler } from './create-handler';
import {
  describeExtraColors,
  describePropertyName,
  isLength,
  warnValue,
} from './read-groups';

/** A CSS function that gives an image. A custom one, `--name()`, can give a color. */
const RE_IMAGE = /^(?!--)(url|[\w-]*(image-set|cross-fade|gradient))\(/;

/**
 * Whether a background is not one color, but an image or more than one color.
 * The browser would drop it all, so the style is ignored with a warning.
 */
function isNotOneColor(
  name: string,
  value: string,
  { groups, output }: ProcessedStyle,
): boolean {
  const isImage = groups[0]?.values.length > 0 && RE_IMAGE.test(output);
  const isMix = groups.length > 1;
  if (!isImage && !isMix && !(groups[0]?.colors.length > 1)) return false;

  checkInDevEnv(() => {
    // The parser warns about this one.
    if (isSpacedCompound(value)) return;

    warnOnceInDevBuild(
      `colors:${name}:${value}`,
      `${name}="${value}" is ignored: a background is one color. ` +
        (isImage
          ? 'Write an image in the `image` style.'
          : isMix
            ? 'Write "#dark 4%, #surface" as "#surface+#dark.04", and any ' +
              'other mix as "color-mix(in srgb, #dark $weight, #surface)".'
            : 'To paint the second color over the first, join them with a plus ' +
              'and give the second an opacity: "#surface+#dark.04".'),
    );
  });
  return true;
}

/**
 * Warns about a word that is no color, such as `surface` for `#surface`. Where
 * `firstColorOf()` finds a color, it warns about the rest.
 */
export function checkColorWord(name: string, value: string): void {
  checkInDevEnv(() => {
    const { groups } = parseStyle(value);
    const all = groups.flatMap((group) => group.all);
    const property = describePropertyName(all);
    if (property) return warnValue(name, value, property);

    const [mod] = groups.flatMap(({ mods }) => mods);
    const word = all.find((item) => item.toLowerCase() === mod);
    if (!word || !/^[a-z][\w.-]*$/i.test(word)) return;
    // The words that an SVG paint can be.
    if (
      /^(svgFill|stroke)$/.test(name) &&
      /^(none|context-(fill|stroke))$/.test(mod)
    ) {
      return;
    }

    warnValue(
      name,
      value,
      `"${word}" is no color. ` +
        (mod === 'none'
          ? 'Write "transparent", or false for no value.'
          : `A color token has a "#": "#${word}".`),
    );
  });
}

/** Warns about the value of a `#name` token in which no color was found. */
export function checkColorToken(
  name: string,
  value: string,
  { output }: ProcessedStyle,
): void {
  checkInDevEnv(() => {
    // What the parser dropped has a warning already.
    if (!output) return;

    // A value has only its first warning.
    checkColorWord(name, value);
    warnValue(name, value, 'it is not a color.');
  });
}

/**
 * Warns about what a CSS property for a color can't read. Its value goes to the
 * page as it is written, so nothing else tells that the browser drops it.
 */
export function checkPlainColors(
  name: string,
  property: string,
  value: StyleValue,
): void {
  checkInDevEnv(() => {
    if (!/-color$|^stroke$/.test(property) || typeof value !== 'string') return;
    // The parser warns about this one.
    if (isSpacedCompound(value)) return;

    // After a warning here, the one below doesn't show: a value has only one.
    checkColorWord(name, value);

    const { groups } = parseStyle(value.replace(/\s*!important\s*$/i, ''));
    const colors = groups.flatMap((group) => group.colors);
    // `column-rule-color` and the like take a list, with a color for each line.
    const hasComma = groups.length > 1 && !property.endsWith('rule-color');
    const max =
      property === 'border-color'
        ? 4
        : /^(border-(block|inline)|scrollbar)-color$/.test(property)
          ? 2
          : 1;
    const length = groups.flatMap(({ values }) => values).find(isLength);
    let problem: string | undefined;

    if (hasComma && colors.length <= max) {
      problem = 'this style reads no comma.';
    } else if (!hasComma && groups.some(({ parts }) => parts.length > 1)) {
      problem =
        'this style reads no slash. ' +
        (max > 1 && !length
          ? 'Write a space instead.'
          : 'For an opacity, write "#name.5".');
    } else if (!hasComma && length) {
      problem = `this style doesn't take "${length}".`;
    } else if (
      // Two colors with a comma can be a mix, such as `#dark 4%, #surface`.
      hasComma ||
      groups.some((group) => group.colors.length && group.all.length > max)
    ) {
      problem = describeExtraColors(max);
    }
    if (problem) warnValue(name, value, problem);
  });
}

function handleFill({
  fill,
  backgroundColor,
  background,
}: {
  fill?: string | boolean;
  backgroundColor?: string | false;
  background?: string;
}) {
  // `fill: true` names no color, and there is no default fill to stand in for
  // one. Passed through, it would become `background-color: true`, which the
  // browser drops, so it is skipped and reported instead.
  checkInDevEnv(() => {
    if (fill !== true) return;
    warnOnceInDevBuild(
      'fill-true',
      'fill: true has no default color and is ignored. Write a color ' +
        "(fill: '#surface'), or false for no fill.",
    );
  });

  // The plain CSS names win over `fill`, and `backgroundColor: false` is no
  // color at all.
  if (!fill || fill === true || backgroundColor != null || background) {
    return null;
  }

  const processed = parseStyle(fill);
  if (isNotOneColor('fill', fill, processed)) return null;

  const color = firstColorOf(fill, processed);
  if (color) return { 'background-color': color };

  // `none` is no color in CSS, so the browser would drop it and keep the color
  // of a rule below, such as its own grey of a button.
  if (processed.output.toLowerCase() === 'none') {
    return { 'background-color': 'transparent' };
  }

  checkColorWord('fill', fill);
  // No color found: the value may still be a custom-property reference the
  // parser classified as a plain value (`$name` is a color only when the name
  // ends with `-color`). An empty output is a value that the parser dropped.
  return processed.output ? { 'background-color': processed.output } : null;
}

export const fillStyle = createHandler(['fill'], handleFill, [
  'backgroundColor',
  'background',
]);

function handleBackgroundColor({
  backgroundColor,
}: {
  backgroundColor?: string | false;
}) {
  if (backgroundColor == null || backgroundColor === false) return null;

  const processed = parseStyle(backgroundColor);
  if (isNotOneColor('backgroundColor', backgroundColor, processed)) {
    return null;
  }
  checkPlainColors('backgroundColor', 'background-color', backgroundColor);

  return { 'background-color': processed.output };
}

export const backgroundColorStyle = createHandler(
  ['backgroundColor'],
  handleBackgroundColor,
);

function handleImage({
  image,
  backgroundImage,
  background,
}: {
  image?: string;
  backgroundImage?: string | false;
  background?: string;
}) {
  // The plain CSS names win over `image`, as they do over `fill`.
  if (!image || backgroundImage != null || background) return null;

  const { output } = parseStyle(image);

  checkInDevEnv(() => {
    if (
      parseStyle(image).groups.some(
        ({ all, colors }) =>
          all.length > 1 ||
          colors.length ||
          // The parser joins what is after a `url()` to it.
          /^url\((?:"[^"]*"|'[^']*'|(?:\\.|[^"')\\])*)\)./.test(all[0]),
      )
    ) {
      warnValue(
        'image',
        image,
        'this style takes only images. Write a color in `fill`, and the rest ' +
          'in `backgroundPosition`, `backgroundSize` or `backgroundRepeat`.',
      );
    }
  });

  return output ? { 'background-image': output } : null;
}

export const imageStyle = createHandler(['image'], handleImage, [
  'backgroundImage',
  'background',
]);

function handleSvgFill({ svgFill }: { svgFill?: string }) {
  if (!svgFill) return null;

  const processed = parseStyle(svgFill);
  let color = firstColorOf(svgFill, processed);
  if (!color) {
    checkColorWord('svgFill', svgFill);
    color = processed.output;
  }

  return color ? { fill: color } : null;
}

export const svgFillStyle = createHandler(['svgFill'], handleSvgFill);

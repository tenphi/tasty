import type { ProcessedStyle } from '../parser/types';
import {
  firstColorOf,
  isDroppedValue,
  parseStyle,
  resolveCustomProperties,
} from '../utils/styles';
import { checkInDevBuild, warnOnceInDevBuild } from '../utils/warnings';

import { createHandler } from './create-handler';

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

  checkInDevBuild(() =>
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
    ),
  );
  return true;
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
  if (fill === true) {
    warnOnceInDevBuild(
      'fill-true',
      'fill: true has no default color and is ignored. Write a color ' +
        "(fill: '#surface'), or false for no fill.",
    );
  }

  // The plain CSS names win over `fill`, and `backgroundColor: false` is no
  // color at all.
  if (typeof fill !== 'string' || backgroundColor != null || background) {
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

  // No color found: the value may still be a custom-property reference the
  // parser classified as a plain value (`$name` is a color only when the name
  // ends with `-color`), so substitute before falling back to the raw input.
  if (isDroppedValue(fill)) return null;

  return { 'background-color': resolveCustomProperties(fill) };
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
  if (!output && isDroppedValue(image)) return null;

  return { 'background-image': output || image };
}

export const imageStyle = createHandler(['image'], handleImage, [
  'backgroundImage',
  'background',
]);

function handleSvgFill({ svgFill }: { svgFill?: string }) {
  if (!svgFill) return null;

  const color = firstColorOf(svgFill, parseStyle(svgFill));
  if (!color && isDroppedValue(svgFill)) return null;

  return { fill: color || resolveCustomProperties(svgFill) };
}

export const svgFillStyle = createHandler(['svgFill'], handleSvgFill);

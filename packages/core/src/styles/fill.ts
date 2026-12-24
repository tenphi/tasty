import type { ProcessedStyle } from '../parser/types';
import {
  isDroppedValue,
  parseStyle,
  resolveCustomProperties,
} from '../utils/styles';
import { warnOnceDev } from '../utils/warnings';

import { createHandler } from './create-handler';

/**
 * Whether a background has more than one color. The browser would drop all of
 * them, so the style is ignored with a warning.
 */
function hasSeveralColors(
  name: string,
  value: string,
  { groups }: ProcessedStyle,
): boolean {
  const isMix = groups.length > 1;
  if (!isMix && !(groups[0]?.colors.length > 1)) return false;

  warnOnceDev(
    `colors:${name}:${value}`,
    `${name}="${value}" is ignored: a background is one color. ` +
      (isMix
        ? 'Write "#dark 4%, #surface" as "#surface+#dark.04", and any other ' +
          'mix as "color-mix(in srgb, #dark $weight, #surface)".'
        : 'To paint the second color over the first, join them with a plus ' +
          'and give the second an opacity: "#surface+#dark.04".'),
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
    warnOnceDev(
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
  if (hasSeveralColors('fill', fill, processed)) return null;

  const color = processed.groups[0]?.colors[0];
  // No color found: the value may still be a custom-property reference the
  // parser classified as a plain value (`$name` is a color only when the name
  // ends with `-color`), so substitute before falling back to the raw input.
  if (!color && isDroppedValue(fill)) return null;

  return { 'background-color': color || resolveCustomProperties(fill) };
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
  if (hasSeveralColors('backgroundColor', backgroundColor, processed)) {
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

  return { 'background-image': parseStyle(image).output || image };
}

export const imageStyle = createHandler(['image'], handleImage, [
  'backgroundImage',
  'background',
]);

function handleSvgFill({ svgFill }: { svgFill?: string }) {
  if (!svgFill) return null;

  const processed = parseStyle(svgFill);
  if (!processed.groups[0]?.colors[0] && isDroppedValue(svgFill)) return null;
  svgFill = processed.groups[0]?.colors[0] || resolveCustomProperties(svgFill);

  return { fill: svgFill };
}

export const svgFillStyle = createHandler(['svgFill'], handleSvgFill);

import { dropVendorPrefix, getShorterNames } from '../utils/string';

import { CSS_SIZE_STYLES, LOGICAL_SIZE_HANDLER_STYLES } from './logical-list';

const OVERFLOWS = ['overflowX', 'overflowY', 'overflowBlock', 'overflowInline'];

/**
 * The styles that write what another style or a plain CSS property sets, when the
 * names don't show it. The names here have no vendor prefix.
 */
const WRITES: Record<string, string[]> = {
  shadow: ['boxShadow'],
  fade: ['mask'],
  whiteSpace: ['textWrap'],
  textOverflow: [
    ...['textWrap', 'whiteSpaceCollapse', 'whiteSpaceTrim'],
    ...['lineClamp', 'boxOrient'],
    ...OVERFLOWS,
  ],
  // `-webkit-user-select`
  userSelect: ['userSelect'],
  scrollbar: OVERFLOWS,
  flow: ['flexFlow', 'flexDirection', 'flexWrap', 'gridAutoFlow'],
  gridArea: ['gridColumn', 'gridRow'],
  gridTemplate: ['gridColumns', 'gridRows', 'gridAreas'],
  gridColumns: ['gridTemplateColumns'],
  gridRows: ['gridTemplateRows'],
  gridAreas: ['gridTemplateAreas'],
};

/** `borderColor` or `marginInline`, but not `marginTop`: Tasty handles sides. */
const PART_OF_SIDES =
  /^(border|margin|padding|inset|scroll(?:Margin|Padding))(?=[A-Z])(?!.*(?:Top|Right|Bottom|Left|Radius)$)/;

/** `inlineMargin`: a style of Tasty for two sides. */
const AXIS = /^(?:block|inline)([A-Z])(.+)/;

/**
 * `inlineMargin` is a part of `margin`, but `inlineSize` is no part of `width`:
 * both set one size. So the one that people give to a component wins.
 */
const SIZE = /^(min|max)?(width|height)$/i;
const LOGICAL_SIZE = /^(min|max)?(block|inline)Size$/i;
const SIZES = [...LOGICAL_SIZE_HANDLER_STYLES, ...CSS_SIZE_STYLES];

const cache = new Map<string, readonly string[]>();

/** The styles that write what `name` sets, by the names that it starts with. */
function getWriters(name: string, starts: string[]): readonly string[] {
  if (SIZE.test(name)) return SIZES;
  if (LOGICAL_SIZE.test(name)) return CSS_SIZE_STYLES;

  const writers: string[] = [];
  const axis = AXIS.exec(name);
  const base = axis
    ? axis[1].toLowerCase() + axis[2]
    : PART_OF_SIDES.exec(name)?.[1];

  if (base) {
    const part = base[0].toUpperCase() + base.slice(1);
    writers.push(...(axis ? [base] : [`block${part}`, `inline${part}`]));
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
      writers.push(base === 'inset' ? side.toLowerCase() : base + side);
    }
  }

  // The name of a corner doesn't start with the one of its shorthand.
  if (name.endsWith('Radius')) writers.push('borderRadius', 'radius');

  for (const style in WRITES) {
    if ([name, ...starts].some((start) => WRITES[style].includes(start))) {
      writers.push(style);
    }
  }

  return writers;
}

/**
 * The names of the styles that a style wins over when both are on an element:
 *
 * - The names that its name starts with, and `all`: `overflow` for `overflowX`.
 * - For a plain CSS property, the styles of Tasty that write it: `radius` for
 *   `borderRadius`, and `marginTop`, which writes all of `margin` when both are
 *   set, for `marginInline`.
 * - `gridTemplate` for `gridColumns`, `gridRows` and `gridAreas`.
 * - For a logical style of Tasty, the physical ones: `margin` and `marginTop`
 *   for `inlineMargin`. For `width` and `height`, `inlineSize` and `blockSize`.
 * - For each of these sizes, the CSS shorthand `size`, and `minSize`.
 *
 * A token has none.
 */
export function getWeakerNames(name: string): readonly string[] {
  let names = cache.get(name);

  if (!names) {
    const starts = getShorterNames(name);
    names = starts.length
      ? [...starts, ...getWriters(dropVendorPrefix(name), starts)]
      : starts;
    cache.set(name, names);
  }

  return names;
}

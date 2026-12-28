import { resolveCustomProperties } from '../utils/styles';

import { warnOnceInDevBuild } from '../utils/warnings';

import { createHandler } from './create-handler';

interface PlacementStyleProps {
  place?: string | boolean;
  placeItems?: string | boolean;
  placeContent?: string | boolean;
  align?: string | boolean;
  justify?: string | boolean;
  alignItems?: string | boolean;
  alignContent?: string | boolean;
  justifyItems?: string | boolean;
  justifyContent?: string | boolean;
}

function str(val: string | boolean | undefined): string | null {
  if (val == null || val === false) return null;
  if (val === true) return 'center';

  return resolveCustomProperties(String(val));
}

/** The values that a style such as `place` has for `align` and `justify`. */
function readPlace(
  name: string,
  value: string | boolean | undefined,
): string[] | null {
  const css = str(value);
  if (!css) return null;

  const [first, second = first, ...rest] = css.trim().split(/\s+/);

  if (rest.length) {
    warnOnceInDevBuild(
      `value:${name}:${css}`,
      `${name}="${css}": takes at most 2 values. The extra values are ignored.`,
    );
  }
  return [first, second];
}

/**
 * Unified placement handler replacing align, justify, and place.
 *
 * Priority (later overrides earlier):
 * 1. place (lowest) — sets all 4 longhands
 * 2. placeItems, placeContent, align, justify (medium) — each sets 2 longhands
 * 3. alignItems, alignContent, justifyItems, justifyContent (highest) — each sets 1 longhand
 */
function handlePlacement({
  place,
  placeItems,
  placeContent,
  align,
  justify,
  alignItems,
  alignContent,
  justifyItems,
  justifyContent,
}: PlacementStyleProps) {
  const result: Record<string, string> = {};

  const both = readPlace('place', place);
  const items = readPlace('placeItems', placeItems) ?? both;
  const content = readPlace('placeContent', placeContent) ?? both;

  if (items) [result['align-items'], result['justify-items']] = items;
  if (content) [result['align-content'], result['justify-content']] = content;

  const alignVal = str(align);

  if (alignVal) {
    result['align-items'] = alignVal;
    result['align-content'] = alignVal;
  }

  const justifyVal = str(justify);

  if (justifyVal) {
    result['justify-items'] = justifyVal;
    result['justify-content'] = justifyVal;
  }

  const alignItemsVal = str(alignItems);

  if (alignItemsVal) result['align-items'] = alignItemsVal;

  const alignContentVal = str(alignContent);

  if (alignContentVal) result['align-content'] = alignContentVal;

  const justifyItemsVal = str(justifyItems);

  if (justifyItemsVal) result['justify-items'] = justifyItemsVal;

  const justifyContentVal = str(justifyContent);

  if (justifyContentVal) result['justify-content'] = justifyContentVal;

  if (Object.keys(result).length === 0) return null;

  return result;
}

export const placementStyle = createHandler(
  [
    'place',
    'placeItems',
    'placeContent',
    'align',
    'justify',
    'alignItems',
    'alignContent',
    'justifyItems',
    'justifyContent',
  ],
  handlePlacement,
);

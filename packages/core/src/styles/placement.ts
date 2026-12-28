import { parseStyle, resolveCustomProperties } from '../utils/styles';
import { checkInDevEnv } from '../utils/warnings';

import { createHandler } from './create-handler';
import { warnValue } from './read-groups';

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

/** A word that makes one value with the word after it, as in `safe center`. */
const RE_FIRST_WORD = /\b(safe|unsafe|first|last|legacy)\n/gi;

/** The values that a style such as `place` has for `align` and `justify`. */
function readPlace(
  name: string,
  value: string | boolean | undefined,
): string[] | null {
  const css = str(value);
  if (!css) return null;

  const { groups } = parseStyle(css);
  const [{ all }] = groups;
  const values = all.join('\n').replace(RE_FIRST_WORD, '$1 ').split('\n');

  checkInDevEnv(() => {
    const problem =
      groups.length > 1
        ? 'this style reads no comma. What is after it is ignored.'
        : css.includes('/')
          ? 'this style reads no slash. Write a space instead.'
          : values.length > 2 &&
            'takes at most 2 values. The extra values are ignored.';
    if (problem) warnValue(name, value, problem);
  });
  return values[0] ? [values[0], values[1] ?? values[0]] : null;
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
  checkInDevEnv(() => {
    for (const [name, value] of Object.entries({ place, align, justify })) {
      const word = /(?<![\w$-])(between|around|evenly)\b/.exec(`${value}`)?.[0];
      if (word) warnValue(name, `${value}`, `write "space-${word}".`);
    }
  });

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

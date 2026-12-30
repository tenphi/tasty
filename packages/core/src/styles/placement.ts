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

/** The values of the first group, which a style such as `place` reads. */
function readValues(css: string): string[] {
  const [{ all }] = parseStyle(css).groups;
  return all.join('\n').replace(RE_FIRST_WORD, '$1 ').split('\n');
}

function checkPlace(
  name: string,
  value: string | boolean | undefined,
  css: string,
  max: number,
): void {
  checkInDevEnv(() => {
    const values = readValues(css);
    // `place` takes it for a value. The other styles write it as it is.
    const isImportant = values.at(-1) === '!important';
    const problem =
      parseStyle(css).groups.length > 1
        ? 'this style reads no comma.'
        : css.includes('/')
          ? 'this style reads no slash. Write a space instead.'
          : max > 1
            ? (isImportant || values.length > max) &&
              'takes at most 2 values. The extra values are ignored.'
            : values.length - Number(isImportant) > max &&
              'takes one value. For both axes, write `place`.';
    if (problem) warnValue(name, value, problem);
  });
}

/** The values that a style such as `place` has for `align` and `justify`. */
function readPlace(
  name: string,
  value: string | boolean | undefined,
): string[] | null {
  const css = str(value);
  if (!css) return null;

  checkPlace(name, value, css, 2);
  const [align, justify = align] = readValues(css);
  return align ? [align, justify] : null;
}

/** The styles for one axis, with the properties that they set. */
const AXIS_STYLES = {
  align: ['align-items', 'align-content'],
  justify: ['justify-items', 'justify-content'],
  alignItems: ['align-items'],
  alignContent: ['align-content'],
  justifyItems: ['justify-items'],
  justifyContent: ['justify-content'],
} as const;

/**
 * Unified placement handler replacing align, justify, and place.
 *
 * Priority (later overrides earlier):
 * 1. place (lowest) — sets all 4 longhands
 * 2. placeItems, placeContent, align, justify (medium) — each sets 2 longhands
 * 3. alignItems, alignContent, justifyItems, justifyContent (highest) — each sets 1 longhand
 */
function handlePlacement(props: PlacementStyleProps) {
  checkInDevEnv(() => {
    for (const [name, value] of Object.entries(props)) {
      const word = /(?<![\w$-])(between|around|evenly)\b/.exec(`${value}`)?.[0];
      if (word && !name.endsWith('Items')) {
        warnValue(name, `${value}`, `write "space-${word}".`);
      }
    }
  });

  const result: Record<string, string> = {};

  const both = readPlace('place', props.place);
  const items = readPlace('placeItems', props.placeItems) ?? both;
  const content = readPlace('placeContent', props.placeContent) ?? both;

  if (items) [result['align-items'], result['justify-items']] = items;
  if (content) [result['align-content'], result['justify-content']] = content;

  for (const name of Object.keys(AXIS_STYLES) as (keyof typeof AXIS_STYLES)[]) {
    const css = str(props[name]);
    if (!css) continue;

    checkPlace(name, props[name], css, 1);
    for (const property of AXIS_STYLES[name]) result[property] = css;
  }

  return Object.keys(result).length ? result : null;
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

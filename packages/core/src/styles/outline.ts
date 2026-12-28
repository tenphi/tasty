import type { StyleValue } from '../utils/styles';
import { checkInDevEnv } from '../utils/warnings';
import { createHandler } from './create-handler';
import { readGroups, warnValue } from './read-groups';
import type { ValueSyntax } from './read-groups';
import { LINE_WORDS, lineValue, readLine } from './shared';
import type { Line } from './shared';

const DEFAULTS: Line = {
  width: '1ow',
  style: 'solid',
  color: 'var(--outline-color)',
};
/** What `auto` leaves out is the browser's choice. */
const AUTO_DEFAULTS: Line = { width: '', style: 'auto', color: '' };

const OUTLINE_SYNTAX: ValueSyntax = {
  colors: 1,
  words: { ...LINE_WORDS, auto: 1 },
  slash: 'part',
};
// There is no default offset for `true` to stand for.
const OFFSET_SYNTAX: ValueSyntax = { values: 1 };

interface OutlineStyleProps {
  outline?: StyleValue;
  outlineOffset?: StyleValue;
}

/**
 * Generates CSS for outline property with optional offset.
 *
 * Syntax:
 * - `outline="2px solid #red"` - outline only
 * - `outline="2px solid #red / 4px"` - outline with offset (slash separator)
 * - `outline="2px / 4px"` - width with offset (simpler form)
 * - `outline={true}` - default 1ow solid outline
 * - `outlineOffset="4px"` - offset as separate prop (can be combined with outline)
 *
 * Priority: the outlineOffset prop takes precedence over the slash syntax in
 * outline, as `minWidth` does over `width: 'min …'`.
 *
 * @return CSS properties for outline and optionally outline-offset
 */
function handleOutline({ outline, outlineOffset }: OutlineStyleProps) {
  const result: Record<string, string> = {};

  const [group] = readGroups(
    'outline',
    lineValue(outline, DEFAULTS.width),
    OUTLINE_SYNTAX,
  );

  if (group) {
    // The `input` of a group has no slash.
    const input = String(outline);
    const [first, offset] = group.parts;
    const line = offset ? first : group;

    // The parser reads `auto` as a value, but here it is the line style of the
    // browser's own focus ring.
    const isAuto = line.values.includes('auto');
    const { css } = readLine(
      'outline',
      input,
      isAuto
        ? {
            ...line,
            mods: ['auto', ...line.mods],
            values: line.values.filter((value) => value !== 'auto'),
          }
        : line,
      isAuto ? AUTO_DEFAULTS : DEFAULTS,
    );
    // What `auto` leaves out is still a space in the text.
    result.outline = isAuto ? css.trim() : css;

    if (offset?.values.length) {
      result['outline-offset'] = offset.values[0];
    }
    if (offset && offset.all.length > 1) {
      checkInDevEnv(() =>
        warnValue('outline', input, 'only the offset goes after the slash.'),
      );
    }
  }

  const [offsetGroup] = readGroups(
    'outlineOffset',
    outlineOffset,
    OFFSET_SYNTAX,
  );
  if (offsetGroup) result['outline-offset'] = offsetGroup.values[0];

  return Object.keys(result).length ? result : null;
}

export const outlineStyle = createHandler(
  ['outline', 'outlineOffset'],
  handleOutline,
);

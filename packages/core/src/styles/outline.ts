import type { StyleValue } from '../utils/styles';
import { checkInDevBuild } from '../utils/warnings';
import { createHandler } from './create-handler';
import { readGroups, warnValue } from './read-groups';
import type { ValueSyntax } from './read-groups';
import { LINE_WORDS, defaultLine, lineValue, readLine } from './shared';

const DEFAULT_WIDTH = '1ow';
const OUTLINE_SYNTAX: ValueSyntax = {
  colors: 1,
  words: LINE_WORDS,
  hasParts: true,
};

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
    lineValue(outline, DEFAULT_WIDTH),
    OUTLINE_SYNTAX,
  );

  if (group) {
    // The `input` of a group has no slash.
    const input = String(outline);
    const [line, offset] = group.parts;

    result.outline = readLine(
      'outline',
      input,
      offset ? line : group,
      defaultLine(DEFAULT_WIDTH, 'var(--outline-color)'),
    ).css;

    if (offset?.values[0]) result['outline-offset'] = offset.values[0];
    checkInDevBuild(() => {
      if (offset && offset.all.length > 1) {
        warnValue('outline', input, 'only the offset goes after the slash.');
      }
    });
  }

  // There is no default offset for `true` to stand for.
  const [offsetGroup] = readGroups('outlineOffset', outlineOffset, {
    values: 1,
  });
  if (offsetGroup) result['outline-offset'] = offsetGroup.values[0];

  return Object.keys(result).length ? result : null;
}

export const outlineStyle = createHandler(
  ['outline', 'outlineOffset'],
  handleOutline,
);

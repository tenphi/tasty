import { CSS_WIDE_KEYWORDS } from '../parser/const';
import type { StyleDetails } from '../parser/types';
import { checkInDevEnv } from '../utils/warnings';

import { createHandler } from './create-handler';
import { isLength, isUntyped, readGroups, warnValue } from './read-groups';
import type { ValueSyntax } from './read-groups';
import { valuesBesideColor } from './shared';

const SHADOW_SYNTAX: ValueSyntax = {
  default: 'var(--shadow)',
  values: 4,
  colors: 1,
  words: { inset: 4, none: 0 },
  groups: 'layers',
};

function toBoxShadow(group: StyleDetails): string {
  const { mods, colors } = group;
  let values = valuesBesideColor(group);

  // Four lengths, and a color that the parser can't type, such as `$ring`.
  if (values.length > 4) {
    values = values.slice(0, colors.length || !values.some(isUntyped) ? 4 : 5);
  }

  return [mods[0], ...values, colors[0]].filter(Boolean).join(' ');
}

function handleShadow({ shadow }: { shadow?: string | boolean }) {
  const groups = readGroups('shadow', shadow, SHADOW_SYNTAX);
  if (!groups.length) return null;

  checkInDevEnv(() => {
    for (const group of groups) {
      const values = valuesBesideColor(group);
      if (values.length === 1 && isLength(values[0])) {
        warnValue(
          'shadow',
          shadow,
          'a shadow needs two offsets, such as "0 1x 2x #dark.20". For no ' +
            'shadow, write "none".',
        );
      }
    }
  });

  const { output } = groups[0];

  return {
    'box-shadow':
      groups.length === 1 && CSS_WIDE_KEYWORDS.has(output)
        ? output
        : groups.map(toBoxShadow).join(','),
  };
}

export const shadowStyle = createHandler(['shadow'], handleShadow);

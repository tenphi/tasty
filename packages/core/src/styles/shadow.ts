import { CSS_WIDE_KEYWORDS } from '../parser/const';
import type { StyleDetails } from '../parser/types';

import { createHandler } from './create-handler';
import { readGroups } from './read-groups';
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
  const lengths = valuesBesideColor(group).slice(0, 4);

  return [mods[0] || '', ...lengths, colors[0] ?? ''].join(' ');
}

function handleShadow({ shadow }: { shadow?: string | boolean }) {
  const groups = readGroups('shadow', shadow, SHADOW_SYNTAX);
  if (!groups.length) return null;

  const { output } = groups[0];

  return {
    'box-shadow':
      groups.length === 1 && CSS_WIDE_KEYWORDS.has(output)
        ? output
        : groups.map(toBoxShadow).join(','),
  };
}

export const shadowStyle = createHandler(['shadow'], handleShadow);

import { CSS_WIDE_KEYWORDS } from '../parser/const';
import type { StyleDetails } from '../parser/types';
import { parseStyle, warnExtraColors } from '../utils/styles';

import { createHandler } from './create-handler';
import { valuesBesideColor } from './shared';

function toBoxShadow(group: StyleDetails): string {
  const { mods, colors } = group;
  const mod = mods[0] || '';
  const shadowColor = colors[0] ?? '';
  warnExtraColors(group);

  return [mod, ...valuesBesideColor(group), shadowColor].join(' ');
}

function handleShadow({ shadow }: { shadow?: string | boolean }) {
  if (!shadow) return null;

  if (shadow === true) shadow = 'var(--shadow)';

  // Shadow layers are split by the parser, not by a plain `split(',')` — a
  // color function brings commas of its own, so `color-mix(in oklab, …)` would
  // otherwise be torn into pieces that are neither a layer nor a color.
  const { groups, output } = parseStyle(shadow);

  return {
    'box-shadow': CSS_WIDE_KEYWORDS.has(output)
      ? output
      : groups.map(toBoxShadow).join(','),
  };
}

export const shadowStyle = createHandler(['shadow'], handleShadow);

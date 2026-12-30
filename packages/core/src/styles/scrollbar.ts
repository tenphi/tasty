import { CSS_WIDE_KEYWORDS } from '../parser/const';
import { checkInDevEnv } from '../utils/warnings';

import { createHandler } from './create-handler';
import { effectiveOverflow } from './overflow';
import { readGroups, warnValue } from './read-groups';
import type { ValueSyntax } from './read-groups';

const SCROLLBAR_SYNTAX: ValueSyntax = {
  default: 'thin',
  colors: 2,
  words: { thin: 0, auto: 0, none: 0, stable: 1, 'both-edges': 1, always: 1 },
  isMacro: true,
};

interface ScrollbarStyleProps {
  scrollbar?: string | boolean;
  overflow?: string;
  textOverflow?: string | boolean;
}

/**
 * Standard CSS scrollbar styling via `scrollbar-width`, `scrollbar-color`,
 * and `scrollbar-gutter`.
 *
 * It writes no `overflow`: `always` needs a scrolling one, which the overflow
 * handler (`overflowStyle`) writes. This handler reads `overflow` and
 * `textOverflow` only to reserve the gutter when the result scrolls.
 *
 * Width values: `thin` (default), `auto`, `none`
 * Modifiers: `stable`, `both-edges`, `always`
 *
 * Note: `auto` is classified as a VALUE_KEYWORD by the parser, so it lands
 * in `values` rather than `mods`. Both locations are checked for robustness.
 */
function handleScrollbar({
  scrollbar,
  overflow,
  textOverflow,
}: ScrollbarStyleProps): Record<string, string> | null {
  const [group] = readGroups('scrollbar', scrollbar, SCROLLBAR_SYNTAX);
  if (!group) return null;

  const { mods, colors, values, output } = group;

  if (CSS_WIDE_KEYWORDS.has(output)) {
    return { 'scrollbar-width': output, 'scrollbar-color': output };
  }

  const defaultThumbColor = 'var(--scrollbar-thumb-color)';
  const defaultTrackColor = 'var(--scrollbar-track-color, transparent)';

  const style: Record<string, string> = {};

  if (mods.includes('none')) {
    checkInDevEnv(() => {
      if (group.all.length === 1) return;
      warnValue(
        'scrollbar',
        scrollbar,
        '"none" hides the scrollbar. The rest is ignored.',
      );
    });

    style['scrollbar-width'] = 'none';

    return style;
  }

  checkInDevEnv(() => {
    // A `$name-color` is in both lists.
    if (values.some((value) => value !== 'auto' && !colors.includes(value))) {
      warnValue(
        'scrollbar',
        scrollbar,
        'its width is "thin", "auto" or "none".',
      );
    }
  });

  // `thin` is the default — accepted as a value for readability but always
  // the fallback when neither `auto` nor `none` is specified.
  // `auto` is a VALUE_KEYWORD in the parser, so it may land in `values`.
  if (mods.includes('auto') || values.includes('auto')) {
    style['scrollbar-width'] = 'auto';
  } else {
    style['scrollbar-width'] = 'thin';
  }

  const thumbColor = colors?.[0] || defaultThumbColor;
  const trackColor = colors?.[1] || defaultTrackColor;
  style['scrollbar-color'] = `${thumbColor} ${trackColor}`;

  if (mods.includes('stable') || mods.includes('both-edges')) {
    style['scrollbar-gutter'] = mods.includes('both-edges')
      ? 'stable both-edges'
      : 'stable';
  }

  if (mods.includes('always')) {
    const result = effectiveOverflow({ overflow, textOverflow, scrollbar });

    // A gutter needs an axis that scrolls: `hidden auto` has one.
    if (
      !style['scrollbar-gutter'] &&
      /\b(?:scroll|auto)\b/i.test(result ?? '')
    ) {
      style['scrollbar-gutter'] = 'stable';
    }
  }

  return style;
}

export const scrollbarStyle = createHandler(['scrollbar'], handleScrollbar, [
  'overflow',
  'textOverflow',
]);

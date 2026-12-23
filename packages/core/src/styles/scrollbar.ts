import { CSS_WIDE_KEYWORDS } from '../parser/const';
import { makeEmptyDetails } from '../parser/types';
import { parseStyle } from '../utils/styles';
import { warnOnceInDevBuild } from '../utils/warnings';

import { createHandler } from './create-handler';
import { effectiveOverflow } from './overflow';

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
  if (!scrollbar) return null;

  if (typeof scrollbar === 'string' && CSS_WIDE_KEYWORDS.has(scrollbar)) {
    return {
      'scrollbar-width': scrollbar,
      'scrollbar-color': scrollbar,
    };
  }

  // `true` is treated as `thin` (empty string is falsy, caught by the guard above)
  const value = scrollbar === true ? 'thin' : scrollbar;
  const processed = parseStyle(String(value));
  const { mods, colors, values } = processed.groups[0] ?? makeEmptyDetails();

  const defaultThumbColor = 'var(--scrollbar-thumb-color)';
  const defaultTrackColor = 'var(--scrollbar-track-color, transparent)';

  const style: Record<string, string> = {};

  if (mods.includes('none')) {
    const ignored = [...mods.filter((m) => m !== 'none'), ...values, ...colors];

    if (ignored.length) {
      warnOnceInDevBuild(
        `scrollbar-none:${ignored.join()}`,
        `scrollbar="none" hides the scrollbar; other tokens are ignored: ${ignored.join(', ')}`,
      );
    }

    style['scrollbar-width'] = 'none';

    return style;
  }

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

    // scrollbar-gutter only applies with scroll/auto overflow
    if (
      !style['scrollbar-gutter'] &&
      (result === 'scroll' || result === 'auto')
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

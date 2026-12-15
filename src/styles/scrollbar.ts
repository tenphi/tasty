import { CSS_WIDE_KEYWORDS } from '../parser/const';
import { makeEmptyDetails } from '../parser/types';
import { parseStyle, resolveCustomProperties } from '../utils/styles';
import type { CSSMap } from '../utils/styles';
import { warn } from '../utils/warnings';

import { textOverflowTruncates } from './display';

interface ScrollbarStyleProps {
  scrollbar?: string | boolean;
  overflow?: string;
  textOverflow?: string | boolean;
}

/**
 * Handles `overflow` and `scrollbar`: one handler, because both write the
 * `overflow` property, and it is the only one that does.
 *
 * `overflow` is, by priority:
 * 1. `hidden` when `textOverflow` truncates, which it needs (the display
 *    handler writes the rest of the truncation and doesn't own `overflow`)
 * 2. the `overflow` value
 * 3. `scroll` for `scrollbar: always`
 *
 * The scrollbar itself is standard CSS scrollbar styling via
 * `scrollbar-width`, `scrollbar-color`, and `scrollbar-gutter`.
 *
 * Width values: `thin` (default), `auto`, `none`
 * Modifiers: `stable`, `both-edges`, `always`
 *
 * Note: `auto` is classified as a VALUE_KEYWORD by the parser, so it lands
 * in `values` rather than `mods`. Both locations are checked for robustness.
 */
export function scrollbarStyle({
  scrollbar,
  overflow,
  textOverflow,
}: ScrollbarStyleProps): CSSMap | CSSMap[] | null {
  const effectiveOverflow = textOverflowTruncates(textOverflow)
    ? 'hidden'
    : overflow
      ? resolveCustomProperties(overflow)
      : undefined;

  if (!scrollbar) {
    return effectiveOverflow ? { overflow: effectiveOverflow } : null;
  }

  const { overflow: scrollOverflow, ...scrollbarCss } = scrollbarDeclarations(
    scrollbar,
    effectiveOverflow,
  );
  const overflowValue = scrollOverflow ?? effectiveOverflow;

  // Two maps, so each merges across states on its own: a plain `scrollbar`
  // next to an `overflow` state map stays one rule instead of repeating in
  // each overflow state's rule.
  return overflowValue
    ? [{ overflow: overflowValue }, scrollbarCss]
    : scrollbarCss;
}

/**
 * The scrollbar's declarations. Sets `overflow` only for `always`, which needs
 * a scrolling one: the given overflow, or `scroll`.
 */
function scrollbarDeclarations(
  scrollbar: string | true,
  overflow: string | undefined,
): Record<string, string> {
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

    if (ignored.length && process.env.NODE_ENV !== 'production') {
      warn(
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
    const effectiveOverflow = overflow || 'scroll';
    style['overflow'] = effectiveOverflow;

    // scrollbar-gutter only applies with scroll/auto overflow
    if (
      !style['scrollbar-gutter'] &&
      (effectiveOverflow === 'scroll' || effectiveOverflow === 'auto')
    ) {
      style['scrollbar-gutter'] = 'stable';
    }
  }

  return style;
}

scrollbarStyle.__lookupStyles = ['scrollbar', 'overflow', 'textOverflow'];
// The display handler handles `textOverflow`; this one reads it for the
// `overflow: hidden` truncation needs.
scrollbarStyle.__readStyles = ['textOverflow'];

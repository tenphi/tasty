import { CSS_WIDE_KEYWORDS } from '../parser/const';
import { parseStyle, resolveCustomProperties } from '../utils/styles';

import { createHandler } from './create-handler';
import { textOverflowTruncates } from './display';

interface OverflowStyleProps {
  overflow?: string;
  textOverflow?: string | boolean;
  scrollbar?: string | boolean;
}

/**
 * Whether a `scrollbar` value asks for a scrolling overflow: the `always`
 * modifier, unless `none` hides the scrollbar.
 */
function scrollbarForcesScroll(scrollbar: unknown): boolean {
  if (typeof scrollbar !== 'string' || CSS_WIDE_KEYWORDS.has(scrollbar)) {
    return false;
  }

  const mods = parseStyle(scrollbar).groups[0]?.mods ?? [];

  return mods.includes('always') && !mods.includes('none');
}

/**
 * The `overflow` an element gets, by priority:
 * 1. `hidden` when `textOverflow` truncates, which it needs
 * 2. the `overflow` value
 * 3. `scroll` for `scrollbar: 'always'`
 */
export function effectiveOverflow({
  overflow,
  textOverflow,
  scrollbar,
}: OverflowStyleProps): string | undefined {
  if (textOverflowTruncates(textOverflow)) return 'hidden';
  if (overflow) return resolveCustomProperties(overflow);

  return scrollbarForcesScroll(scrollbar) ? 'scroll' : undefined;
}

/**
 * Handles `overflow`, and is the only handler that writes the `overflow`
 * property. It reads `textOverflow` and `scrollbar`, whose handlers need an
 * `overflow` but leave it to this one, so the three always agree on it.
 */
function handleOverflow(
  props: OverflowStyleProps,
): Record<string, string> | null {
  const overflow = effectiveOverflow(props);

  return overflow ? { overflow } : null;
}

export const overflowStyle = createHandler(['overflow'], handleOverflow, [
  'textOverflow',
  'scrollbar',
]);

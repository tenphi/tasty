import { CSS_WIDE_KEYWORDS } from '../parser/const';
import { makeEmptyDetails } from '../parser/types';
import { parseStyle } from '../utils/styles';
import type { NoType } from './types';

export function gapStyle({
  display = 'block',
  flow,
  gap,
}: {
  display?: string | NoType;
  flow?: string | NoType;
  gap?: string | number | boolean | NoType;
}) {
  if (typeof gap === 'number') {
    gap = `${gap}px`;
  }

  if (!gap) {
    return null;
  }

  if (gap === true) {
    gap = '1x';
  }

  if (CSS_WIDE_KEYWORDS.has(String(gap))) {
    return { gap: String(gap) };
  }

  const isGrid = typeof display === 'string' && display.includes('grid');
  const isFlex = typeof display === 'string' && display.includes('flex');
  const isWrap = flow
    ? flow.includes('wrap') && !flow.includes('nowrap')
    : false;

  if (!isGrid && flow == null) {
    flow = isFlex ? 'row' : 'column';
  }

  const processed = parseStyle(gap);
  const { values } = processed.groups[0] ?? makeEmptyDetails();

  gap = values.join(' ');

  if (isGrid || isFlex) {
    return { gap };
  }

  const gapDir = flow && flow.includes('row') ? 'right' : 'bottom';

  return isWrap
    ? [
        {
          'margin-right': `calc(-1 * ${values[1] || values[0]})`,
          'margin-bottom': `calc(-1 * ${values[0]})`,
        },
        {
          $: '& > *',
          'margin-right': values[1] || values[0],
          'margin-bottom': values[0],
        },
      ]
    : {
        $: '& > *:not(:last-child)',
        [`margin-${gapDir}`]: gap,
      };
}

gapStyle.__lookupStyles = ['display', 'flow', 'gap'];
// It picks its CSS from `display` and `flow`, which other handlers emit.
gapStyle.__readStyles = ['display', 'flow'];

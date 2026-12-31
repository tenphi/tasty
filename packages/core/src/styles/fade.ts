import { CSS_WIDE_KEYWORDS } from '../parser/const';
import type { StyleDetails } from '../parser/types';
import { DIRECTIONS } from '../utils/styles';

import { createHandler } from './create-handler';
import { readGroups } from './read-groups';
import type { ValueSyntax } from './read-groups';
import { DIRECTION_WORDS } from './shared';

const FADE_SYNTAX: ValueSyntax = {
  default: '2x',
  values: 4,
  colors: 2,
  words: DIRECTION_WORDS,
  groups: 'sides',
  isMacro: true,
};

// Positional counterparts to DIRECTIONS: top, right, bottom, left.
const GRADIENT_DIRECTIONS = ['to bottom', 'to left', 'to top', 'to right'];

// Default mask colors (standard black with alpha for gradient masks)
const DEFAULT_TRANSPARENT_COLOR = 'rgb(0 0 0 / 0)';
const DEFAULT_OPAQUE_COLOR = 'rgb(0 0 0 / 1)';

/**
 * Process a single group and append gradient strings for its directions.
 */
function processGroup(
  group: StyleDetails,
  isOnlyGroup: boolean,
  gradients: string[],
): void {
  const { values, mods, colors } = group;

  // Extract colors: first = transparent mask color, second = opaque mask color
  const transparentColor = colors[0] || DEFAULT_TRANSPARENT_COLOR;
  const opaqueColor = colors[1] || DEFAULT_OPAQUE_COLOR;
  const [firstSize] = values;
  let isNamed = false;

  // A group that names edges takes a single width, applied to every edge it
  // names — different widths per edge come from comma groups
  // (`fade: '3x top, 1x bottom'`). A group that names none covers all four
  // edges and keeps plain CSS shorthand order, so `fade: '3x 1x'` fades block
  // edges at 3x and inline edges at 1x, matching `padding`.
  for (const mod of mods) {
    const directionIndex = DIRECTIONS.indexOf(mod);
    if (directionIndex === -1) continue;

    isNamed = true;
    gradients.push(
      `linear-gradient(${GRADIENT_DIRECTIONS[directionIndex]}, ${transparentColor} 0%, ${opaqueColor} ${firstSize})`,
    );
  }

  if (isNamed || !isOnlyGroup) return;

  // If this is the only group and no directions are specified, apply it to
  // every edge in CSS shorthand order.
  for (let i = 0; i < DIRECTIONS.length; i++) {
    const size = values[i] || values[i % 2] || firstSize;

    gradients.push(
      `linear-gradient(${GRADIENT_DIRECTIONS[i]}, ${transparentColor} 0%, ${opaqueColor} ${size})`,
    );
  }
}

function handleFade({ fade }: { fade?: string | boolean }) {
  if (!fade) return null;

  const groups = readGroups('fade', fade, FADE_SYNTAX);
  const isOnlyGroup = groups.length === 1;

  if (isOnlyGroup && CSS_WIDE_KEYWORDS.has(groups[0].output)) {
    const { output } = groups[0];
    return { mask: output, 'mask-composite': output };
  }

  // Process all groups and collect gradients
  const gradients: string[] = [];

  for (const group of groups) {
    processGroup(group, isOnlyGroup, gradients);
  }

  if (!gradients.length) return null;

  return {
    mask: gradients.join(', '),
    'mask-composite': 'intersect',
  };
}

export const fadeStyle = createHandler(['fade'], handleFade);

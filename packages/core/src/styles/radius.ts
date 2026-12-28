import { DIRECTIONS } from '../utils/styles';
import { createHandler } from './create-handler';
import { readGroups } from './read-groups';
import type { ValueSyntax } from './read-groups';
import { DIRECTION_WORDS, isKeyword, needsLonghands } from './shared';

const SHARP = 'var(--sharp-radius)';

const RADIUS_LONGHANDS = [
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
];

/**
 * Single-corner modifiers, indexed to match `RADIUS_LONGHANDS`.
 *
 * A directional modifier (`top`, `right`, …) addresses the corner *pair* along
 * that edge, so it cannot express one corner on its own. These name a corner
 * directly: `radius: 'top-right'` rounds only the top-right corner.
 */
const CORNERS = [
  'top-left',
  'top-right',
  'bottom-right',
  'bottom-left',
] as const;

/**
 * Corner indices (into `RADIUS_LONGHANDS`) addressed by the given modifiers.
 * Empty when no corner was named, so callers fall back to all corners.
 */
function cornerIndices(mods: string[]): number[] {
  const out = new Set<number>();

  DIRECTIONS.forEach((dir, i) => {
    if (!mods.includes(dir)) return;

    out.add(i);
    out.add((i + 1) % 4);
  });

  CORNERS.forEach((corner, i) => {
    if (mods.includes(corner)) out.add(i);
  });

  return [...out];
}

const RADIUS_WORDS = {
  ...DIRECTION_WORDS,
  'top-left': 1,
  'top-right': 1,
  'bottom-right': 1,
  'bottom-left': 1,
  leaf: 2,
  backleaf: 2,
  round: 0,
  ellipse: 0,
};
const RADIUS_SYNTAX: ValueSyntax = {
  default: '1r',
  values: 4,
  words: RADIUS_WORDS,
  slash: 'axis',
};

function handleRadius({ radius }: { radius?: string | number | boolean }) {
  const [group] = readGroups('radius', radius, RADIUS_SYNTAX);
  if (!group) return null;

  const { mods } = group;
  let { values } = group;

  // `1r / 2r`, as in CSS: the horizontal radii, then the vertical ones.
  if (group.parts.length > 1 && !mods.some((mod) => mod in RADIUS_WORDS)) {
    const axes = group.parts
      .map((part) => part.values.slice(0, 4).join(' '))
      .filter(Boolean);
    if (axes.length > 1) {
      return { 'border-radius': axes.slice(0, 2).join(' / ') };
    }
  }

  const corners = mods.length ? cornerIndices(mods) : [];

  if (corners.length && values.length === 1 && isKeyword(values[0])) {
    return Object.fromEntries(
      corners.map((i) => [RADIUS_LONGHANDS[i], values[0]]),
    );
  }

  if (mods.includes('round')) {
    values = ['9999rem'];
  } else if (mods.includes('ellipse')) {
    values = ['50%'];
  }

  const [round, sharp = SHARP] = values;

  if (mods.includes('leaf')) {
    values = [sharp, round, sharp, round];
  } else if (mods.includes('backleaf')) {
    values = [round, sharp, round, sharp];
  } else if (corners.length) {
    values = RADIUS_LONGHANDS.map((_, i) =>
      corners.includes(i) ? round : '0',
    );
  }

  const [
    topLeft,
    topRight = topLeft,
    bottomRight = topLeft,
    bottomLeft = topRight,
  ] = values;
  const all = [topLeft, topRight, bottomRight, bottomLeft];

  if (needsLonghands(all)) {
    return Object.fromEntries(
      RADIUS_LONGHANDS.map((prop, i) => [prop, all[i]]),
    );
  }

  return {
    // Equal keywords are one: a shorthand can't have a second one.
    'border-radius': isKeyword(topLeft)
      ? topLeft
      : values.slice(0, 4).join(' '),
  };
}

export const radiusStyle = createHandler(['radius'], handleRadius);

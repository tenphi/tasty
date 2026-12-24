import { makeEmptyDetails } from '../parser/types';
import { DIRECTIONS, parseStyle } from '../utils/styles';
import { createHandler } from './create-handler';
import {
  extractCSSWideKeyword,
  needsLonghands,
  resolveDefaultValue,
} from './shared';

/** Radius for a group that names no value; the same `1r` as `radius: true`. */
const DEFAULT_RADIUS = '1r';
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

function handleRadius({ radius }: { radius?: string | number | boolean }) {
  if (typeof radius === 'number') {
    radius = `${radius}px`;
  }

  if (!radius) return null;

  if (radius === true) radius = '1r';

  const processed = parseStyle(radius);
  const group = processed.groups[0] ?? makeEmptyDetails();
  const { mods } = group;
  let { values } = group;

  const keyword = extractCSSWideKeyword(group);
  const corners = mods.length ? cornerIndices(mods) : [];

  if (keyword && corners.length) {
    return Object.fromEntries(
      corners.map((i) => [RADIUS_LONGHANDS[i], keyword]),
    );
  }

  if (mods.includes('round')) {
    values = ['9999rem'];
  } else if (mods.includes('ellipse')) {
    values = ['50%'];
  } else if (!values.length) {
    values = [resolveDefaultValue(DEFAULT_RADIUS)];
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

  if (mods.includes('longhand') || needsLonghands(all)) {
    return Object.fromEntries(
      RADIUS_LONGHANDS.map((prop, i) => [prop, all[i]]),
    );
  }

  return {
    'border-radius': values.join(' '),
  };
}

export const radiusStyle = createHandler(['radius'], handleRadius);

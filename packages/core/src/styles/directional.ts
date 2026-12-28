import { DIRECTIONS } from '../utils/styles';
import type { StyleValue } from '../utils/styles';
import { readGroups } from './read-groups';
import { DIRECTION_WORDS, needsLonghands } from './shared';

type Direction = 'top' | 'right' | 'bottom' | 'left';

export interface DirectionalConfig {
  /** CSS property name (e.g. 'padding', 'margin', 'inset', 'scroll-margin') */
  property: string;
  /**
   * The value that `true` stands for, and a group without a value (e.g. `'1x'`,
   * `'0'`). Written in Tasty syntax, so units follow `configure({ units })`.
   */
  defaultValue: string;
  /** The value of a side that no group names (e.g. '0', 'auto') */
  defaultInit: string;
  /**
   * For `inset`: a style of one side is a CSS property of its own (`top`), and
   * without `inset` it sets nothing else.
   *
   * It also adds the word `dock`, which expands the named side(s) to the
   * perpendicular pair, so `inset: 'bottom dock'` pins the bottom edge and spans
   * the full width (`inset: auto 0 0 0`).
   */
  isInset?: boolean;
}

const DOCK_WORDS = { ...DIRECTION_WORDS, dock: 2 };

function optimizeShorthand(
  property: string,
  [top, right, bottom, left]: string[],
): Record<string, string> {
  if (top === right && right === bottom && bottom === left) {
    return { [property]: top };
  }
  if (top === bottom && left === right) {
    return { [property]: `${top} ${left}` };
  }

  return { [property]: `${top} ${right} ${bottom} ${left}` };
}

/**
 * Core directional style logic shared by padding, margin, inset, scrollMargin.
 */
export function processDirectionalStyle(
  { property, defaultValue, defaultInit, isInset }: DirectionalConfig,
  props: Partial<Record<Direction | 'main', StyleValue>>,
): Record<string, string> | null {
  const sideName = (i: number) =>
    isInset ? DIRECTIONS[i] : `${property}-${DIRECTIONS[i]}`;
  const writeSides = (values: (string | undefined)[]) => {
    const result: Record<string, string> = {};

    values.forEach((value, i) => {
      if (value) result[sideName(i)] = value;
    });
    return result;
  };

  const groups = readGroups(property, props.main, {
    default: defaultValue,
    values: 4,
    words: isInset ? DOCK_WORDS : DIRECTION_WORDS,
    groups: 'sides',
  });
  const ownValues = DIRECTIONS.map((direction, i) => {
    const value = props[direction as Direction];
    if (value == null) return undefined;

    return readGroups(sideName(i), value, {
      default: defaultValue,
      values: 1,
    })[0]?.values[0];
  });

  if (!groups.length) {
    if (!ownValues.some(Boolean)) return null;
    if (isInset) return writeSides(ownValues);
  }

  let edges = [defaultInit, defaultInit, defaultInit, defaultInit];

  for (const { mods, values } of groups) {
    const [value, second = value, third = value, fourth = second] = values;
    const named = mods
      .map((mod) => DIRECTIONS.indexOf(mod))
      .filter((i) => i !== -1);

    if (!named.length) {
      // No direction named — plain CSS shorthand order (1-4 values).
      edges = [value, second, third, fourth];
      continue;
    }

    // Span first so an explicitly named direction always wins over the value it
    // would otherwise inherit as a perpendicular side. `2x 4x bottom dock` pins
    // the bottom at 2x and insets the spanned sides by 4x.
    if (isInset && mods.includes('dock')) {
      for (const i of named) edges[(i + 1) % 4] = edges[(i + 3) % 4] = second;
    }
    // A group that names directions has one value for all of them.
    for (const i of named) edges[i] = value;
  }

  edges = edges.map((edge, i) => ownValues[i] ?? edge);

  return needsLonghands(edges)
    ? writeSides(edges)
    : optimizeShorthand(property, edges);
}

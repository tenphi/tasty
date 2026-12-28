import { DIRECTIONS } from '../utils/styles';
import type { StyleValue } from '../utils/styles';
import { createHandler } from './create-handler';
import { readGroups } from './read-groups';
import type { ValueSyntax } from './read-groups';
import {
  DIRECTION_WORDS,
  LINE_WORDS,
  defaultLine,
  lineValue,
  readLine,
} from './shared';

/** The side longhands, in `DIRECTIONS` order. */
const SIDE_STYLES = [
  'borderTop',
  'borderRight',
  'borderBottom',
  'borderLeft',
] as const;

const SIDE_SYNTAX: ValueSyntax = { colors: 1, words: LINE_WORDS };
const BORDER_SYNTAX: ValueSyntax = {
  ...SIDE_SYNTAX,
  words: { ...DIRECTION_WORDS, ...LINE_WORDS },
  groups: 'sides',
};

const DEFAULT_WIDTH = '1bw';
const getDefaults = () => defaultLine(DEFAULT_WIDTH, 'var(--border-color)');

/**
 * The lines of a border value, one for each of `sides`, which are the words that
 * name them. Later groups override earlier ones, and a group that names no side
 * is for all of them.
 *
 * A group for some sides takes what it leaves out from the group for all sides:
 * the top is dashed in `'1bw dashed, 2bw top'`.
 */
export function readBorder(
  name: string,
  value: StyleValue,
  syntax: ValueSyntax,
  sides: readonly string[],
): string[] | null {
  const groups = readGroups(name, lineValue(value, DEFAULT_WIDTH), syntax);
  if (!groups.length) return null;

  const defaults = getDefaults();
  const lines: (string | undefined)[] = [];
  let base = defaults;
  let rest = defaults;

  for (const group of groups) {
    const named = sides.map((side) => group.mods.includes(side));
    const isForAll = !named.includes(true);
    const line = readLine(name, group.input, group, isForAll ? defaults : base);

    named.forEach((isNamed, i) => {
      if (isNamed || isForAll) lines[i] = line.css;
    });
    // `0` and `none` would hide the line at the top of `'none, 1bw top'`.
    if (isForAll) {
      base = {
        width: parseFloat(line.width) === 0 ? defaults.width : line.width,
        style: /^(none|hidden)$/.test(line.style) ? defaults.style : line.style,
        color: line.color,
      };
    }
    // The sides that the only group doesn't name keep its style and color.
    if (groups.length === 1) rest = line;
  }

  return sides.map((_, i) => lines[i] ?? `0 ${rest.style} ${rest.color}`);
}

/**
 * Border style handler with multi-group support.
 *
 * Single group:
 * - `border="1bw solid #red"` - all sides
 * - `border="1bw solid #red top left"` - only top and left
 *
 * Several groups:
 * - `border="1bw #red, 2bw #blue top"` - all sides red 1bw, then top overridden to blue 2bw
 * - `border="1bw, dashed top bottom, #purple left right"` - base 1bw, dashed on top/bottom, purple on left/right
 *
 * A side (`borderTop`, …) takes a value of one group, and applies over `border`
 * in every state, as `top` does over `inset`.
 */
function handleBorder({
  border,
  ...sideValues
}: Partial<Record<'border' | (typeof SIDE_STYLES)[number], StyleValue>>) {
  const result: Record<string, string> = {};
  const lines = readBorder('border', border, BORDER_SYNTAX, DIRECTIONS);

  if (lines?.every((line) => line === lines[0])) {
    result.border = lines[0];
  } else {
    lines?.forEach((line, i) => {
      result[`border-${DIRECTIONS[i]}`] = line;
    });
  }

  SIDE_STYLES.forEach((name, i) => {
    if (sideValues[name] == null) return;

    const value = lineValue(sideValues[name], DEFAULT_WIDTH);
    const [group] = readGroups(name, value, SIDE_SYNTAX);
    if (!group) return;

    const line = readLine(name, group.input, group, getDefaults());
    result[`border-${DIRECTIONS[i]}`] = line.css;
  });

  return Object.keys(result).length ? result : null;
}

export const borderStyle = createHandler(
  ['border', ...SIDE_STYLES],
  handleBorder,
);

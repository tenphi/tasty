import { toSnakeCase } from '../utils/string';
import { DIRECTIONS } from '../utils/styles';
import type { StyleValue } from '../utils/styles';
import { createHandler } from './create-handler';
import { readGroups } from './read-groups';
import type { ValueSyntax } from './read-groups';
import { DIRECTION_WORDS, LINE_WORDS, lineValue, readLine } from './shared';
import type { Line } from './shared';

/** The side longhands, in `DIRECTIONS` order. */
const SIDE_STYLES = [
  'borderTop',
  'borderRight',
  'borderBottom',
  'borderLeft',
] as const;
const SIDE_PROPERTIES = SIDE_STYLES.map(toSnakeCase);

const SIDE_SYNTAX: ValueSyntax = { colors: 1, words: LINE_WORDS };
const BORDER_SYNTAX: ValueSyntax = {
  ...SIDE_SYNTAX,
  words: { ...DIRECTION_WORDS, ...LINE_WORDS },
  groups: 'sides',
};

const DEFAULTS: Line = {
  width: '1bw',
  style: 'solid',
  color: 'var(--border-color)',
};

/**
 * What a group for all sides gives to a later one for some of them. `0` and
 * `none` would hide the line at the top of `'none, 1bw top'`.
 */
function toBase({ width = '', style = '', color }: Partial<Line>) {
  return {
    width: parseFloat(width) === 0 ? undefined : width || undefined,
    style: /^(none|hidden)?$/.test(style) ? undefined : style,
    color,
  };
}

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
  const groups = readGroups(name, lineValue(value, DEFAULTS.width), syntax);
  if (!groups.length) return null;

  const lines: string[] = [];
  let base: Partial<Line> | undefined;
  // The sides that the only group doesn't name keep its style and color.
  let rest: Partial<Line> = DEFAULTS;

  for (const group of groups) {
    const { mods, input } = group;
    const isForAll = !mods.length || !sides.some((side) => mods.includes(side));
    const line = readLine(
      name,
      input,
      group,
      DEFAULTS,
      isForAll ? undefined : base && toBase(base),
    );

    for (let i = 0; i < sides.length; i++) {
      if (isForAll || mods.includes(sides[i])) lines[i] = line.css;
    }
    if (isForAll) base = line;
    if (groups.length === 1) rest = line;
  }

  for (let i = 0; i < sides.length; i++) {
    lines[i] ??=
      `0 ${rest.style ?? DEFAULTS.style} ${rest.color ?? DEFAULTS.color}`;
  }
  return lines;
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
function handleBorder(
  styles: Partial<Record<'border' | (typeof SIDE_STYLES)[number], StyleValue>>,
) {
  const result: Record<string, string> = {};
  const lines = readBorder('border', styles.border, BORDER_SYNTAX, DIRECTIONS);

  if (lines?.every((line) => line === lines[0])) {
    result.border = lines[0];
  } else {
    lines?.forEach((line, i) => {
      result[SIDE_PROPERTIES[i]] = line;
    });
  }

  SIDE_STYLES.forEach((name, i) => {
    if (styles[name] == null) return;

    const value = lineValue(styles[name], DEFAULTS.width);
    const [group] = readGroups(name, value, SIDE_SYNTAX);
    if (!group) return;

    result[SIDE_PROPERTIES[i]] = readLine(
      name,
      group.input,
      group,
      DEFAULTS,
    ).css;
  });

  return Object.keys(result).length ? result : null;
}

export const borderStyle = createHandler(
  ['border', ...SIDE_STYLES],
  handleBorder,
);

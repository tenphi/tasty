import { DIRECTIONS } from '../utils/styles';
import type { StyleValue } from '../utils/styles';
import { createHandler } from './create-handler';
import { readGroups } from './read-groups';
import type { ValueSyntax } from './read-groups';
import { DIRECTION_WORDS, LINE_WORDS, readLine } from './shared';
import type { Line } from './shared';

/** The side longhands, in `DIRECTIONS` order. */
const SIDE_STYLES = [
  'borderTop',
  'borderRight',
  'borderBottom',
  'borderLeft',
] as const;

const SIDE_SYNTAX: ValueSyntax = {
  default: '1bw',
  colors: 1,
  words: LINE_WORDS,
};
const BORDER_SYNTAX: ValueSyntax = {
  ...SIDE_SYNTAX,
  words: { ...DIRECTION_WORDS, ...LINE_WORDS },
  groups: 'sides',
};

const DEFAULT_COLOR = 'var(--border-color)';

/** The lines that the groups of a border value give, with their words. */
export function readBorder(
  name: string,
  value: StyleValue,
  syntax: ValueSyntax,
): (Line & { mods: string[] })[] {
  return readGroups(name, value === 0 ? '0' : value, syntax).map((group) => ({
    mods: group.mods,
    ...readLine(name, group.input, group, '1bw', DEFAULT_COLOR),
  }));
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
 * Later groups override earlier groups for conflicting directions.
 *
 * A side (`borderTop`, …) takes a value of one group, and applies over `border`
 * in every state, as `top` does over `inset`.
 */
function handleBorder({
  border,
  ...sideValues
}: Partial<Record<'border' | (typeof SIDE_STYLES)[number], StyleValue>>) {
  let result = mainBorderStyle(border);

  SIDE_STYLES.forEach((name, i) => {
    if (sideValues[name] == null) return;

    const [line] = readBorder(name, sideValues[name], SIDE_SYNTAX);
    if (!line) return;

    result ??= {};
    result[`border-${DIRECTIONS[i]}`] = line.css;
  });

  return result;
}

export const borderStyle = createHandler(
  ['border', ...SIDE_STYLES],
  handleBorder,
);

/** The `border` value alone. */
function mainBorderStyle(border: StyleValue): Record<string, string> | null {
  const lines = readBorder('border', border, BORDER_SYNTAX);
  if (!lines.length) return null;

  // Later groups override earlier ones. One without a direction is for all sides.
  const sides: (Line | undefined)[] = DIRECTIONS.map(() => undefined);
  let base: Line | undefined;
  let hasDirections = false;

  for (const line of lines) {
    const named = DIRECTIONS.map((direction) => line.mods.includes(direction));
    const isDirected = named.includes(true);

    if (isDirected) hasDirections = true;
    else base = line;

    named.forEach((isNamed, i) => {
      if (isNamed || !isDirected) sides[i] = line;
    });
  }

  if (!hasDirections && base) return { border: base.css };

  // A side that no group names has no width. It keeps the style and the color of
  // the group for all sides, or of the only group.
  const { style, color } =
    base ??
    (lines.length === 1 ? lines[0] : { style: 'solid', color: DEFAULT_COLOR });

  return Object.fromEntries(
    DIRECTIONS.map((direction, i) => [
      `border-${direction}`,
      sides[i]?.css ?? `0 ${style} ${color}`,
    ]),
  );
}

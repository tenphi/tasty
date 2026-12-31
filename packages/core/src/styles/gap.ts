import { createHandler } from './create-handler';
import { readGroups } from './read-groups';
import type { ValueSyntax } from './read-groups';
import { isKeyword, needsLonghands } from './shared';
import type { NoType } from './types';

type GapValue = string | number | boolean | NoType;

const GAP_SYNTAX: ValueSyntax = {
  default: '1x',
  values: 2,
  words: { normal: 0 },
};
const PART_SYNTAX: ValueSyntax = { ...GAP_SYNTAX, values: 1 };

/**
 * The values a gap style gives, in `<row> <column>` order: up to two for `gap`,
 * one for a longhand. Empty when the style is unset.
 */
function parseGapValues(
  name: string,
  value: GapValue,
  syntax: ValueSyntax,
): string[] {
  const [group] = readGroups(name, value, syntax);
  if (!group) return [];

  const { mods, values, all } = group;
  // The parser takes `normal` for a modifier.
  return mods.includes('normal')
    ? all.flatMap((word) =>
        values.includes(word) ? word : /^normal$/i.test(word) ? 'normal' : [],
      )
    : values;
}

/**
 * The native properties for the parts. With `gap` set, both parts go in one
 * `gap` declaration; with only longhands, each sets its own property, as `top`
 * alone does for `inset`. A keyword doesn't share the shorthand.
 */
function nativeGap(
  row: string | undefined,
  column: string | undefined,
  shorthand: boolean,
): Record<string, string> {
  if (
    shorthand &&
    row != null &&
    column != null &&
    !needsLonghands([row, column])
  ) {
    return { gap: row === column ? row : `${row} ${column}` };
  }

  const result: Record<string, string> = {};

  if (row != null) result['row-gap'] = row;
  if (column != null) result['column-gap'] = column;

  return result;
}

/**
 * `gap`, `rowGap` and `columnGap` in one handler, as `padding` handles its
 * longhands: a longhand overrides its part of `gap`, so their state maps
 * combine into exclusive conditions and one rule sets each property.
 */
function handleGap({
  display = 'block',
  flow,
  gap,
  rowGap,
  columnGap,
}: {
  display?: string | NoType;
  flow?: string | NoType;
  gap?: GapValue;
  rowGap?: GapValue;
  columnGap?: GapValue;
}) {
  const values = parseGapValues('gap', gap, GAP_SYNTAX);
  const rowValue = parseGapValues('rowGap', rowGap, PART_SYNTAX)[0];
  const columnValue = parseGapValues('columnGap', columnGap, PART_SYNTAX)[0];
  const row = rowValue ?? values[0];
  const column = columnValue ?? values[1] ?? values[0];

  if (row == null && column == null) {
    return null;
  }

  const hasGap = values.length > 0;
  const isGrid = typeof display === 'string' && /grid/i.test(display);
  const isFlex = typeof display === 'string' && /flex/i.test(display);

  // Without `gap`, a longhand is its own CSS property on any layout, as `top`
  // is for `inset`: the display may come from outside the styles (a base
  // component, a token), and `column-gap` also spaces a multi-column layout.
  if (isGrid || isFlex || !hasGap) {
    return nativeGap(row, column, hasGap);
  }

  // A block has no gap: `gap` spaces the children with margins, its longhands
  // included. A column (the default flow) uses the row part, a row the column
  // part, and a wrapping flow both. A keyword part, which margins can't stand in
  // for, and a longhand the flow doesn't use (`columnGap` in a multi-column
  // layout), render as their own property; the unused part of `gap` renders
  // nothing.
  const isWrap = flow ? /wrap/i.test(flow) && !/nowrap/i.test(flow) : false;
  const isRow = flow ? /row/i.test(flow) : false;
  const margins: Record<string, string> = {};
  const native: { row?: string; column?: string } = {};

  for (const [part, side, value, isLonghand, isUsed] of [
    ['column', 'right', column, columnValue != null, isWrap || isRow],
    ['row', 'bottom', row, rowValue != null, isWrap || !isRow],
  ] as const) {
    if (value == null) continue;

    const isWord = value === 'normal' || isKeyword(value);

    if (isUsed && !isWord) {
      margins[`margin-${side}`] = value;
    } else if (isLonghand || isWord) {
      native[part] = value;
    }
  }

  const container = nativeGap(native.row, native.column, hasGap);
  const rules: Record<string, string>[] = [];

  if (isWrap) {
    // The container takes back the margins of the last row and column.
    for (const prop in margins) {
      container[prop] = `calc(-1 * ${margins[prop]})`;
    }
  }

  if (Object.keys(container).length) {
    rules.push(container);
  }

  if (Object.keys(margins).length) {
    rules.push({ $: isWrap ? '& > *' : '& > *:not(:last-child)', ...margins });
  }

  return rules.length > 1 ? rules : (rules[0] ?? null);
}

// It picks its CSS from `display` and `flow`, which other handlers emit.
export const gapStyle = createHandler(
  ['gap', 'rowGap', 'columnGap'],
  handleGap,
  ['display', 'flow'],
);

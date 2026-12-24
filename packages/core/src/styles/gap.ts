import { CSS_WIDE_KEYWORDS } from '../parser/const';
import { makeEmptyDetails } from '../parser/types';
import { parseStyle } from '../utils/styles';
import { warnOnceDev } from '../utils/warnings';
import { createHandler } from './create-handler';
import type { NoType } from './types';

type GapValue = string | number | boolean | NoType;

/**
 * A part that margins cannot stand in for: a CSS-wide keyword, which defers to
 * the cascade, or `normal`.
 */
function isKeyword(value: string): boolean {
  return value === 'normal' || CSS_WIDE_KEYWORDS.has(value);
}

/**
 * The values a gap style gives, in `<row> <column>` order: up to two for `gap`,
 * one for a longhand. Empty when the style is unset.
 */
function parseGapValues(name: string, value: GapValue, max: number): string[] {
  if (value == null || value === false || value === '') return [];
  if (typeof value === 'number') return [`${value}px`];

  const str = value === true ? '1x' : String(value);

  const { values, mods } = parseStyle(str).groups[0] ?? makeEmptyDetails();

  // The parser takes `normal` for a modifier.
  if (!values.length && mods.includes('normal')) return ['normal'];

  if (values.length > max) {
    warnOnceDev(
      `extra-values:${name}:${str}`,
      `${name}="${str}": takes at most ${max} value${max > 1 ? 's' : ''}. ` +
        `The extra values are ignored.`,
    );
  }

  return values;
}

/**
 * The native properties for the parts. With `gap` set, both parts go in one
 * `gap` declaration; with only longhands, each sets its own property, as `top`
 * alone does for `inset`. A CSS-wide keyword cannot share the shorthand.
 */
function nativeGap(
  row: string | undefined,
  column: string | undefined,
  shorthand: boolean,
): Record<string, string> {
  if (shorthand && row != null && column != null) {
    if (row === column) return { gap: row };

    if (!CSS_WIDE_KEYWORDS.has(row) && !CSS_WIDE_KEYWORDS.has(column)) {
      return { gap: `${row} ${column}` };
    }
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
  const values = parseGapValues('gap', gap, 2);
  const rowValue = parseGapValues('rowGap', rowGap, 1)[0];
  const columnValue = parseGapValues('columnGap', columnGap, 1)[0];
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
  // part, and a wrapping flow both. A keyword part, and a longhand the flow
  // doesn't use (`columnGap` in a multi-column layout), render as their own
  // property; the unused part of `gap` renders nothing.
  const isWrap = flow ? /wrap/i.test(flow) && !/nowrap/i.test(flow) : false;
  const isRow = flow ? /row/i.test(flow) : false;
  const margins: Record<string, string> = {};
  const native: { row?: string; column?: string } = {};

  for (const [part, side, value, isLonghand, isUsed] of [
    ['column', 'right', column, columnValue != null, isWrap || isRow],
    ['row', 'bottom', row, rowValue != null, isWrap || !isRow],
  ] as const) {
    if (value == null) continue;

    if (isUsed && !isKeyword(value)) {
      margins[`margin-${side}`] = value;
    } else if (isLonghand || isKeyword(value)) {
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

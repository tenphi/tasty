import type { StyleHandler } from '../utils/styles';
import { readBorder } from './border';
import { createHandler } from './create-handler';
import {
  LOGICAL_BORDER_STYLES,
  LOGICAL_INSET_STYLES,
  LOGICAL_MARGIN_STYLES,
  LOGICAL_PADDING_STYLES,
  LOGICAL_SCROLL_MARGIN_STYLES,
  LOGICAL_SCROLL_PADDING_STYLES,
} from './logical-list';
import { readGroups } from './read-groups';
import type { ValueSyntax } from './read-groups';
import { LINE_WORDS, needsLonghands } from './shared';

type LogicalValue = string | number | boolean | undefined;

/** The words that name an edge, each for a group with one value. */
const EDGE_WORDS = { start: 1, end: 1 };

interface LogicalAxisConfig<Name extends string> {
  styleName: Name;
  cssProperty: string;
  /** The value of `true`, and of a group without a value. */
  defaultValue: string;
  /** The value of an edge that no group names. */
  defaultInit: string;
}

/** Two edges as one axis shorthand, or as longhands when they can't share it. */
function writeEdges(
  cssProperty: string,
  start: string,
  end: string,
  canShare: boolean,
): Record<string, string> {
  return start === end || canShare
    ? { [cssProperty]: start === end ? start : `${start} ${end}` }
    : { [`${cssProperty}-start`]: start, [`${cssProperty}-end`]: end };
}

type LogicalHandlerMap<Names extends readonly string[]> = {
  [Name in Names[number]]: StyleHandler<Partial<Record<Name, LogicalValue>>>;
};

/**
 * Create one enhanced handler for one logical axis/category pair.
 *
 * The handler owns the native axis shorthand and its start/end declarations,
 * but never reads or converts a physical property. The browser remains
 * responsible for resolving logical edges from writing mode and direction.
 */
function logicalAxisStyle<const Name extends string>({
  styleName,
  cssProperty,
  defaultValue,
  defaultInit,
}: LogicalAxisConfig<Name>): StyleHandler<Partial<Record<Name, LogicalValue>>> {
  const handler = (styles: Partial<Record<Name, LogicalValue>>) => {
    const groups = readGroups(styleName, styles[styleName], {
      default: defaultValue,
      values: 2,
      words: EDGE_WORDS,
      groups: 'sides',
    });
    if (!groups.length) return null;

    let start = defaultInit;
    let end = defaultInit;

    for (const { mods, values } of groups) {
      const isStart = mods.includes('start');
      const isEnd = mods.includes('end');

      if (isStart || !isEnd) start = values[0];
      if (isEnd) end = values[0];
      else if (!isStart) end = values[1] ?? values[0];
    }

    return writeEdges(cssProperty, start, end, !needsLonghands([start, end]));
  };

  return createHandler([styleName], handler);
}

const BORDER_SYNTAX: ValueSyntax = {
  default: '1bw',
  colors: 1,
  words: { ...EDGE_WORDS, ...LINE_WORDS },
  groups: 'sides',
};

/** Create one enhanced border handler for one logical axis. */
function logicalBorderStyle<const Name extends string>(
  styleName: Name,
  cssProperty: string,
): StyleHandler<Partial<Record<Name, LogicalValue>>> {
  const handler = (styles: Partial<Record<Name, LogicalValue>>) => {
    const lines = readBorder(styleName, styles[styleName], BORDER_SYNTAX);
    if (!lines.length) return null;

    let start: string | undefined;
    let end: string | undefined;
    let fallback = '0 solid var(--border-color)';

    for (const { mods, css, style, color } of lines) {
      const isStart = mods.includes('start');
      const isEnd = mods.includes('end');

      if (isStart || isEnd) fallback = `0 ${style} ${color}`;
      if (isStart || !isEnd) start = css;
      if (isEnd || !isStart) end = css;
    }

    return writeEdges(cssProperty, start ?? fallback, end ?? fallback, false);
  };

  return createHandler([styleName], handler);
}

function logicalAxisStyles<const Names extends readonly [string, string]>(
  styleNames: Names,
  cssProperty: string,
  defaultValue: string,
  defaultInit: string,
): LogicalHandlerMap<Names> {
  return Object.fromEntries(
    styleNames.map((styleName, index) => [
      styleName,
      logicalAxisStyle({
        styleName,
        cssProperty: `${cssProperty}-${index ? 'inline' : 'block'}`,
        defaultValue,
        defaultInit,
      }),
    ]),
  ) as LogicalHandlerMap<Names>;
}

function logicalBorderStyles<const Names extends readonly [string, string]>(
  styleNames: Names,
): LogicalHandlerMap<Names> {
  return Object.fromEntries(
    styleNames.map((styleName, index) => [
      styleName,
      logicalBorderStyle(styleName, `border-${index ? 'inline' : 'block'}`),
    ]),
  ) as LogicalHandlerMap<Names>;
}

/** One handler per logical axis/category; native CSS longhands stay ordinary. */
export const logicalStyleHandlers = {
  ...logicalAxisStyles(LOGICAL_PADDING_STYLES, 'padding', '1x', '0'),
  ...logicalAxisStyles(LOGICAL_MARGIN_STYLES, 'margin', '1x', '0'),
  ...logicalAxisStyles(LOGICAL_INSET_STYLES, 'inset', '0', 'auto'),
  ...logicalAxisStyles(
    LOGICAL_SCROLL_MARGIN_STYLES,
    'scroll-margin',
    '1x',
    '0',
  ),
  ...logicalAxisStyles(
    LOGICAL_SCROLL_PADDING_STYLES,
    'scroll-padding',
    '1x',
    '0',
  ),
  ...logicalBorderStyles(LOGICAL_BORDER_STYLES),
} as const;

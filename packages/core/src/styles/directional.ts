import { toSnakeCase } from '../utils/string';
import { DIRECTIONS } from '../utils/styles';
import type { StyleValue } from '../utils/styles';
import { createHandler } from './create-handler';
import { readGroups } from './read-groups';
import type { ValueSyntax } from './read-groups';
import { DIRECTION_WORDS, needsLonghands } from './shared';

interface DirectionalConfig {
  /**
   * The value that `true` stands for, and a group without a value (e.g. `'1x'`,
   * `'0'`). Written in Tasty syntax, so units follow `configure({ units })`.
   */
  defaultValue: string;
  /** The value of a side that no group names (e.g. '0', 'auto') */
  defaultInit: string;
  /**
   * Adds the word `dock`, which expands the named side(s) to the perpendicular
   * pair, so `inset: 'bottom dock'` pins the bottom edge and spans the full width
   * (`inset: auto 0 0 0`).
   */
  canDock?: boolean;
}

function writeShorthand(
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
 * Creates the handler of a style for the four sides of a box, such as `padding`.
 * It takes the name of that style, then those of its sides in `DIRECTIONS` order.
 */
export function directionalStyle<
  const Names extends readonly [string, string, string, string, string],
>(
  styleNames: Names,
  { defaultValue, defaultInit, canDock }: DirectionalConfig,
) {
  const [mainStyle, ...sideStyles] = styleNames;
  const mainProperty = toSnakeCase(mainStyle);
  const sideProperties = sideStyles.map(toSnakeCase);
  const mainSyntax: ValueSyntax = {
    default: defaultValue,
    values: 4,
    words: canDock ? { ...DIRECTION_WORDS, dock: 2 } : DIRECTION_WORDS,
    groups: 'sides',
  };
  const sideSyntax: ValueSyntax = { default: defaultValue, values: 1 };

  const handler = (styles: Partial<Record<string, StyleValue>>) => {
    const groups = readGroups(mainStyle, styles[mainStyle], mainSyntax);
    let edges = groups.length
      ? [defaultInit, defaultInit, defaultInit, defaultInit]
      : [];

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
      if (canDock && mods.includes('dock')) {
        for (const i of named) edges[(i + 1) % 4] = edges[(i + 3) % 4] = second;
      }
      // A group that names directions has one value for all of them.
      for (const i of named) edges[i] = value;
    }

    sideStyles.forEach((name, i) => {
      if (styles[name] == null) return;

      const [group] = readGroups(name, styles[name], sideSyntax);
      if (group) edges[i] = group.values[0];
    });

    if (groups.length && !needsLonghands(edges)) {
      return writeShorthand(mainProperty, edges);
    }

    // The style of a side alone sets nothing else, as the CSS property of that
    // name.
    const result: Record<string, string> = {};
    edges.forEach((edge, i) => {
      result[sideProperties[i]] = edge;
    });
    return edges.length ? result : null;
  };

  return createHandler(styleNames, handler);
}

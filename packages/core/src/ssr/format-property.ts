/**
 * Format `@property` rules.
 */

import type { PropertyDefinition } from '../injector/types';
import { inferSyntaxFromValue } from '../properties';
import { parseStyle } from '../utils/styles';
import { checkInDevEnv, warnOnceInDevBuild } from '../utils/warnings';

/** A hex color as the parser writes it: a token first, and then the color. */
const RE_HEX_COLOR = /var\(--[\da-f]+-color,\s?(#[\da-f]+)\)/g;

/** The rule for a custom property, by its CSS name (`--name`). */
export function formatPropertyRule(
  cssName: string,
  definition: PropertyDefinition,
): string {
  return `@property ${cssName} { ${formatPropertyDeclarations(cssName, definition)} }`;
}

/** Whether an inferred rule, or only its syntax, is the one without a type. */
const isUntyped = (rule: string): boolean => rule.includes('*');

/**
 * The cascade layer of an inferred `@property` rule. A rule outside a layer wins
 * over it, wherever it comes, and every definition is outside. In the same way,
 * a rule without a type (`syntax: "*"`) wins over the types, which are in a layer
 * inside.
 */
export const getPropertyLayer = (rule: string): string =>
  isUntyped(rule) ? '@layer tastyle' : '@layer tastyle.types';

/** Puts inferred `@property` rules into their layers, with one block for each. */
export function formatPropertyTypes(rules: Iterable<string>): string {
  const layers: Record<string, string[]> = {};
  for (const rule of rules) (layers[getPropertyLayer(rule)] ??= []).push(rule);

  return Object.entries(layers)
    .map(([layer, css]) => `${layer} { ${css.join('\n')} }`)
    .join('\n');
}

/**
 * Whether a property doesn't need `rule`: a definition or the first type stays,
 * and only a rule without a type takes the place of a type.
 *
 * @param known - What the property has: `definition`, or an inferred rule
 * @param rule - An inferred rule, or only its syntax
 */
export function hasPropertyType(
  known: string | undefined,
  rule: string,
): boolean {
  return (
    known != null &&
    (known === 'definition' || isUntyped(known) || !isUntyped(rule))
  );
}

export function formatPropertyDeclarations(
  cssName: string,
  definition: PropertyDefinition,
): string {
  const parts: string[] = [];

  if (definition.syntax != null) {
    let syntax = String(definition.syntax).trim();
    if (!/^['"]/u.test(syntax)) syntax = `"${syntax}"`;
    parts.push(`syntax: ${syntax};`);
  }

  // CSS requires `inherits`.
  parts.push(`inherits: ${(definition.inherits ?? true) ? 'true' : 'false'};`);

  if (definition.initialValue != null) {
    const text = String(definition.initialValue);
    // `8px` stays as it is, also in an app that turns `px` into `rem`: CSS takes
    // no relative length here. The parser resolves custom units and functions.
    // CSS takes no `var()` either, so a hex color is only the color.
    const initialValue = inferSyntaxFromValue(text)
      ? text
      : parseStyle(text).output.replace(RE_HEX_COLOR, '$1');
    parts.push(`initial-value: ${initialValue};`);
  }

  const css = parts.join(' ');
  checkInDevEnv(() => {
    const isTyped = !/^syntax: ['"]\*/.test(css);
    const [, value = ''] = /initial-value: (.+);$/s.exec(css) ?? [];
    const mistake = !css.startsWith('syntax')
      ? 'it has no `syntax`'
      : !value
        ? isTyped && 'it has no `initialValue`'
        : (value.includes('var(') ||
            (isTyped &&
              /\d(?:r?(?:em|ex|ch|cap|ic|lh)|cq\w+)\b/.test(value))) &&
          'its `initialValue` can be no token and no relative length, such as `1em`';

    if (mistake) {
      warnOnceInDevBuild(
        `property:${cssName}:${css}`,
        `Browsers ignore "@property ${cssName} { ${css} }": ${mistake}.`,
      );
    }
  });
  return css;
}

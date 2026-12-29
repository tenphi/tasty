/**
 * Format `@property` rules.
 */

import type { PropertyDefinition } from '../injector/types';
import type { StyleValue } from '../utils/styles';
import { parseStyle } from '../utils/styles';

/** The rule for a custom property, by its CSS name (`--name`). */
export function formatPropertyRule(
  cssName: string,
  definition: PropertyDefinition,
): string {
  return `@property ${cssName} { ${formatPropertyDeclarations(definition)} }`;
}

const TYPE_LAYER = '@layer tastyle.types';

/**
 * The cascade layer of an inferred `@property` rule. A rule outside a layer wins
 * over it, wherever it comes, and every definition is outside. In the same way,
 * a rule without a type (`syntax: "*"`) wins over the types, which are in a layer
 * inside.
 */
export const getPropertyLayer = (css: string): string =>
  css.includes('syntax: "*"') ? '@layer tastyle' : TYPE_LAYER;

/** Puts inferred `@property` rules into their layers, with one block for each. */
export function formatPropertyTypes(rules: Iterable<string>): string {
  const layers: Record<string, string[]> = {};
  for (const rule of rules) (layers[getPropertyLayer(rule)] ??= []).push(rule);

  return Object.entries(layers)
    .map(([layer, css]) => `${layer} { ${css.join('\n')} }`)
    .join('\n');
}

/**
 * Whether a property needs no other inferred rule: the first type stays, and a
 * rule without a type takes its place.
 *
 * @param types - The inferred rules so far, by CSS name
 */
export function hasPropertyType(
  types: ReadonlyMap<string, string>,
  name: string,
  css: string,
): boolean {
  const known = types.get(name);
  return (
    known === css || (known != null && getPropertyLayer(css) === TYPE_LAYER)
  );
}

export function formatPropertyDeclarations(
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
    const initialValue =
      typeof definition.initialValue === 'number'
        ? definition.initialValue
        : // The parser resolves custom units and functions.
          parseStyle(definition.initialValue as StyleValue).output;
    parts.push(`initial-value: ${initialValue};`);
  }

  return parts.join(' ');
}

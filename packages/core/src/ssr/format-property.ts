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

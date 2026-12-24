/**
 * Format `@property` rules.
 */

import type { PropertyDefinition } from '../injector/types';
import { getEffectiveDefinition } from '../properties';
import type { StyleValue } from '../utils/styles';
import { parseStyle } from '../utils/styles';

/** The rule a property token registers, or an empty string for a wrong name. */
export function formatPropertyCSS(
  token: string,
  definition: PropertyDefinition,
): string {
  const property = getEffectiveDefinition(token, definition);

  return property
    ? formatPropertyRule(property.cssName, property.definition)
    : '';
}

/** The rule for a custom property, by its CSS name (`--name`). */
export function formatPropertyRule(
  cssName: string,
  definition: PropertyDefinition,
): string {
  return `@property ${cssName} { ${formatPropertyDeclarations(definition)} }`;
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

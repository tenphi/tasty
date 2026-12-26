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

/**
 * Puts the `@property` rules for the types that values show into a cascade
 * layer without a name. A rule outside a layer wins over them, wherever it
 * comes, and every definition is outside.
 */
export function formatPropertyTypes(rules: Iterable<string>): string {
  const css = [...rules].join('\n');
  return css && `@layer { ${css} }`;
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

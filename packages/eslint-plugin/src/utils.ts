import type { TSESTree } from '@typescript-eslint/utils';
import type { Scope } from '@typescript-eslint/utils/ts-eslint';
import { BUILT_IN_UNITS, CSS_UNITS } from './constants.js';
import type { ResolvedConfig } from './types.js';

/** Strip TypeScript wrappers that do not change an expression's runtime value. */
export function unwrapExpression(node: TSESTree.Node): TSESTree.Node {
  let current = node;

  while (
    current.type === 'TSAsExpression' ||
    current.type === 'TSSatisfiesExpression' ||
    current.type === 'TSNonNullExpression' ||
    current.type === 'TSTypeAssertion' ||
    current.type === 'TSInstantiationExpression'
  ) {
    current = current.expression;
  }

  return current;
}

/** The inverse of `unwrapExpression()`: the node with its TypeScript wrappers. */
export function outermostExpression(node: TSESTree.Node): TSESTree.Node {
  let current = node;
  while (current.parent && unwrapExpression(current.parent) === node) {
    current = current.parent;
  }
  return current;
}

/**
 * A variable's one value definition. TypeScript declares a same-named type or
 * interface (`const Box = tasty(…); type Box = …`) on the same variable, so
 * type definitions are set aside; null for a redeclared or type-only name.
 */
export function valueDefinition(
  variable: Scope.Variable,
): Scope.Definition | null {
  const defs = variable.defs.filter((def) => def.type !== 'Type');
  return defs.length === 1 ? defs[0] : null;
}

/** A whole-string pattern in which `*` matches any run of characters. */
export function wildcardPattern(pattern: string): RegExp {
  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  return new RegExp(`^${escaped.replace(/\\\*/g, '.*')}$`);
}

/**
 * Gets the string value of a property key node.
 */
export function getKeyName(key: TSESTree.Node): string | null {
  if (key.type === 'Identifier') return key.name;
  if (key.type === 'Literal' && typeof key.value === 'string') return key.value;
  if (key.type === 'Literal' && typeof key.value === 'number')
    return String(key.value);
  return null;
}

/**
 * Gets the string value of a node if it is a string literal.
 */
export function getStringValue(node: TSESTree.Node): string | null {
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return node.value;
  }
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0].value.cooked ?? null;
  }
  return null;
}

/** The number that is written as `2` or `-2`, or null. */
export function getNumberValue(node: TSESTree.Node): number | null {
  if (node.type === 'UnaryExpression' && node.operator === '-') {
    const value = getNumberValue(node.argument);
    return value === null ? null : -value;
  }
  return node.type === 'Literal' && typeof node.value === 'number'
    ? node.value
    : null;
}

/** Whether a node is `undefined` as written. */
export function isUndefined(node: TSESTree.Node): boolean {
  return node.type === 'Identifier' && node.name === 'undefined';
}

/** Whether a node is `null` as written. */
export function isNullLiteral(node: TSESTree.Node): boolean {
  return node.type === 'Literal' && node.raw === 'null';
}

/**
 * Checks if a value node is a static literal.
 */
export function isStaticValue(node: TSESTree.Node): boolean {
  node = unwrapExpression(node);
  if (node.type === 'Literal') return true;
  if (
    node.type === 'UnaryExpression' &&
    node.operator === '-' &&
    node.argument.type === 'Literal'
  ) {
    return true;
  }
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return true;
  }
  if (node.type === 'ArrayExpression') {
    return node.elements.every((el) => el !== null && isStaticValue(el));
  }
  if (node.type === 'ObjectExpression') {
    return node.properties.every(
      (prop) =>
        prop.type === 'Property' && !prop.computed && isStaticValue(prop.value),
    );
  }
  return false;
}

/**
 * Checks if a string looks like a raw hex color (not a token).
 * Hex colors: #fff, #ffff, #ffffff, #ffffffff (3, 4, 6, or 8 hex chars).
 */
export function isRawHexColor(value: string): boolean {
  if (!value.startsWith('#')) return false;
  const hex = value.slice(1).split('.')[0];
  if (![3, 4, 6, 8].includes(hex.length)) return false;
  return /^[0-9a-fA-F]+$/.test(hex);
}

/**
 * Extracts custom unit from a value token like "2x", "1.5r", "3cols".
 * Returns the unit name, or null if not a custom-unit value.
 */
export function extractCustomUnit(token: string): string | null {
  const match = token.match(/^-?[\d.]+([a-zA-Z]+)$/);
  if (!match) return null;
  return match[1];
}

/** Whether a unit is one of Tasty, CSS or the config. All work in any case. */
export function isValidUnit(unit: string, config: ResolvedConfig): boolean {
  if (config.units === false) return true;
  const name = unit.toLowerCase();
  return (
    BUILT_IN_UNITS.has(name) ||
    CSS_UNITS.has(name) ||
    !!config.units?.some((own) => own.toLowerCase() === name)
  );
}

/**
 * How a known name is written, given one that differs only in letter case:
 * `px` for `PX`, `translateX` for `translatex`.
 */
export function findUsualCase(
  name: string,
  ...known: Iterable<string>[]
): string | undefined {
  const folded = name.toLowerCase();
  for (const names of known) {
    for (const item of names) {
      if (item.toLowerCase() === folded) return item;
    }
  }
  return undefined;
}

/**
 * Finds a property by key name in an object expression.
 */
export function findProperty(
  obj: TSESTree.ObjectExpression,
  name: string,
): TSESTree.Property | undefined {
  for (const prop of obj.properties) {
    if (prop.type === 'Property' && !prop.computed) {
      const keyName = getKeyName(prop.key);
      if (keyName === name) return prop;
    }
  }
  return undefined;
}

/** The entries of an object written in place, under the names they have. */
export function objectEntries(
  node: TSESTree.Node | undefined,
): { name: string; key: TSESTree.Node; value: TSESTree.Node }[] {
  const object = node && unwrapExpression(node);
  if (object?.type !== 'ObjectExpression') return [];

  return object.properties.flatMap((prop) => {
    if (prop.type !== 'Property' || prop.computed) return [];
    const name = getKeyName(prop.key);
    return name === null
      ? []
      : [{ name, key: prop.key, value: unwrapExpression(prop.value) }];
  });
}

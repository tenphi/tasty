import type { TSESTree } from '@typescript-eslint/utils';
import type { Scope } from '@typescript-eslint/utils/ts-eslint';
import {
  BUILT_IN_UNITS,
  CSS_UNITS,
  BUILT_IN_STATE_PREFIXES,
} from './constants.js';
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
 * Validates color token syntax.
 * Returns null if valid, or an error message if invalid.
 */
export function validateColorTokenSyntax(token: string): string | null {
  // Strip leading # or ##
  let name = token;
  if (name.startsWith('##')) {
    name = name.slice(2);
  } else if (name.startsWith('#')) {
    name = name.slice(1);
  } else {
    return 'Color token must start with #';
  }

  if (name.length === 0) return 'Empty color token name';

  // Check for opacity suffix
  const dotIndex = name.indexOf('.');
  if (dotIndex !== -1) {
    const tokenName = name.slice(0, dotIndex);
    const opacitySuffix = name.slice(dotIndex + 1);

    if (tokenName.length === 0) return 'Empty color token name before opacity';

    if (opacitySuffix.startsWith('$')) {
      // Dynamic opacity from CSS custom property — always valid
      return null;
    }

    if (opacitySuffix.length === 0) return 'Trailing dot with no opacity value';

    // Tasty reads the digits as a decimal fraction (`.5` and `.50` are 50%,
    // `.150` is 15%), so any digit string is in range.
    if (!/^\d+$/.test(opacitySuffix)) {
      return /^-\d+$/.test(opacitySuffix)
        ? 'Opacity cannot be negative'
        : `Invalid opacity value '${opacitySuffix}'`;
    }
  }

  return null;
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

/**
 * Checks if a unit is valid (built-in, CSS, or in config).
 */
export function isValidUnit(unit: string, config: ResolvedConfig): boolean {
  if (config.units === false) return true;
  if (BUILT_IN_UNITS.has(unit)) return true;
  if (CSS_UNITS.has(unit)) return true;
  if (Array.isArray(config.units) && config.units.includes(unit)) return true;
  return false;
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
 * Checks if a state alias key (starting with @) is known.
 */
export function isKnownStateAlias(
  key: string,
  config: ResolvedConfig,
): boolean {
  // Built-in prefixes
  for (const prefix of BUILT_IN_STATE_PREFIXES) {
    if (key === prefix || key.startsWith(prefix + '(')) return true;
  }
  // Container query shorthand
  if (key.startsWith('@(')) return true;
  // Config aliases
  return config.states.includes(key);
}

/**
 * Checks if a CSS selector string is basically valid.
 */
export function isValidSelector(selector: string): string | null {
  if (selector.length === 0) return 'Selector cannot be empty';

  // Check balanced brackets
  let depth = 0;
  for (const char of selector) {
    if (char === '(' || char === '[') depth++;
    if (char === ')' || char === ']') depth--;
    if (depth < 0) return 'Unbalanced brackets in selector';
  }
  if (depth !== 0) return 'Unbalanced brackets in selector';

  return null;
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

/**
 * Collects local predefined state alias names from a styles ObjectExpression.
 * Local states are top-level `@name` keys with string literal values,
 * mirroring the runtime's `extractLocalPredefinedStates()`.
 */
export function collectLocalStateAliases(
  node: TSESTree.ObjectExpression,
): string[] {
  const aliases: string[] = [];

  for (const prop of node.properties) {
    if (prop.type !== 'Property' || prop.computed) continue;

    const key = getKeyName(prop.key);
    if (key === null) continue;
    if (!/^@[A-Za-z][A-Za-z0-9-]*$/.test(key)) continue;

    // Skip built-in prefixes — they are not local state definitions
    if (BUILT_IN_STATE_PREFIXES.has(key)) continue;

    // Must have a string value to be a state definition
    if (getStringValue(prop.value) !== null) {
      aliases.push(key);
    }
  }

  return aliases;
}

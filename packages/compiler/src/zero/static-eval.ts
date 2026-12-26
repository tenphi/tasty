/**
 * Build-time evaluation of the literals `tastyStatic()` takes.
 *
 * Shared by the Babel plugin, for the file it transforms, and by the base
 * lookup, for the files it reads: `fail` builds the error for a node, so each
 * points at the right file.
 */

import * as t from '@babel/types';

/** Builds the error to throw for a node that can't be evaluated. */
export type Fail = (node: t.Node, message: string) => Error;

/** Drops what types and parentheses wrap around an expression. */
export function unwrap(node: t.Node): t.Node {
  let current = node;

  while (
    t.isTSAsExpression(current) ||
    t.isTSSatisfiesExpression(current) ||
    t.isTSNonNullExpression(current) ||
    t.isTSTypeAssertion(current) ||
    t.isParenthesizedExpression(current)
  ) {
    current = current.expression;
  }

  return current;
}

/**
 * Evaluate an ObjectExpression to a plain JavaScript object.
 * Only supports static values that can be determined at build time.
 */
export function evaluateObjectExpression(
  node: t.ObjectExpression,
  fail: Fail,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const prop of node.properties) {
    if (t.isSpreadElement(prop)) {
      throw fail(
        prop,
        'Spread elements are not supported in tastyStatic() - styles must be fully static',
      );
    }

    if (!t.isObjectProperty(prop)) {
      throw fail(prop, 'Only object properties are supported in tastyStatic()');
    }

    // Get key
    let key: string;
    if (t.isIdentifier(prop.key) && !prop.computed) {
      key = prop.key.name;
    } else if (t.isStringLiteral(prop.key)) {
      key = prop.key.value;
    } else {
      throw fail(
        prop.key,
        'Dynamic property keys are not supported in tastyStatic()',
      );
    }

    // Get value
    result[key] = evaluateExpression(prop.value, fail);
  }

  return result;
}

/**
 * Evaluate an expression to a JavaScript value.
 */
function evaluateExpression(expression: t.Node, fail: Fail): unknown {
  const node = unwrap(expression);

  if (t.isStringLiteral(node)) {
    return node.value;
  }

  if (t.isNumericLiteral(node)) {
    return node.value;
  }

  if (t.isBooleanLiteral(node)) {
    return node.value;
  }

  if (t.isNullLiteral(node)) {
    return null;
  }

  if (t.isIdentifier(node, { name: 'undefined' })) {
    return undefined;
  }

  if (t.isArrayExpression(node)) {
    return node.elements.map((el) => {
      if (el === null) return null;
      if (t.isSpreadElement(el)) {
        throw fail(el, 'Spread elements are not supported in tastyStatic()');
      }
      return evaluateExpression(el, fail);
    });
  }

  if (t.isObjectExpression(node)) {
    return evaluateObjectExpression(node, fail);
  }

  if (t.isTemplateLiteral(node)) {
    // Only support template literals without expressions
    if (node.expressions.length > 0) {
      throw fail(
        node,
        'Template literals with expressions are not supported in tastyStatic()',
      );
    }
    return node.quasis.map((q) => q.value.cooked).join('');
  }

  if (t.isUnaryExpression(node, { operator: '-' })) {
    const arg = evaluateExpression(node.argument, fail);
    if (typeof arg === 'number') {
      return -arg;
    }
  }

  throw fail(
    node,
    `Dynamic expressions are not supported in tastyStatic() - got ${node.type}. ` +
      'All values must be static literals.',
  );
}

import type { TSESTree } from '@typescript-eslint/utils';
import type { TastyContext } from '../context.js';
import { getKeyName, unwrapExpression } from '../utils.js';

/**
 * What a JSX element is, for prop rules: a recognized Tasty component, any
 * other component (capitalized or member tag), or a native element.
 */
export type JSXElementKind = 'tasty' | 'component' | 'element';

/** An explicit JSX attribute, or a key of an inline object spread. */
export type JSXPropNode = TSESTree.JSXAttribute | TSESTree.Property;

/**
 * Inspect explicit props and inline object spreads on JSX elements without
 * evaluating spread bindings. `classify` picks the elements to check and what
 * the check is told about each; `null` skips the element.
 */
/**
 * The visible keys of an inline object literal, through inline spreads of
 * object literals. A spread binding is not evaluated.
 */
function visitInlineObject(
  node: TSESTree.Node,
  check: (name: string, prop: TSESTree.Property) => void,
): void {
  node = unwrapExpression(node);
  if (node.type !== 'ObjectExpression') return;
  for (const prop of node.properties) {
    if (prop.type === 'SpreadElement') {
      visitInlineObject(prop.argument, check);
    } else {
      const name = prop.computed
        ? getKeyName(unwrapExpression(prop.key))
        : getKeyName(prop.key);
      // A computed identifier is dynamic; a computed string literal is visible.
      if (
        name !== null &&
        (!prop.computed || unwrapExpression(prop.key).type === 'Literal')
      ) {
        check(name, prop);
      }
    }
  }
}

export function jsxElementPropListeners<T>(
  ctx: TastyContext,
  classify: (node: TSESTree.JSXOpeningElement) => T | null,
  check: (name: string, node: JSXPropNode, target: T) => void,
) {
  function visitSpread(node: TSESTree.Node, target: T): void {
    visitInlineObject(node, (name, prop) => check(name, prop, target));
  }

  return {
    ImportDeclaration(node: TSESTree.ImportDeclaration) {
      ctx.trackImport(node);
    },
    JSXOpeningElement(node: TSESTree.JSXOpeningElement) {
      const target = classify(node);
      if (target === null) return;
      for (const attribute of node.attributes) {
        if (attribute.type === 'JSXSpreadAttribute')
          visitSpread(attribute.argument, target);
        else if (attribute.name.type === 'JSXIdentifier')
          check(attribute.name.name, attribute, target);
      }
    },
  };
}

/**
 * Inspect explicit props and inline object spreads on every JSX element without
 * evaluating spread bindings. `kinds` limits which elements are classified and
 * checked, so a Tasty-only rule never runs component recognition elsewhere.
 */
export function jsxPropListeners(
  ctx: TastyContext,
  kinds: ReadonlySet<JSXElementKind>,
  check: (name: string, node: JSXPropNode, kind: JSXElementKind) => void,
) {
  function classify(node: TSESTree.JSXOpeningElement): JSXElementKind | null {
    let name = node.name;
    while (name.type === 'JSXMemberExpression') name = name.object;
    // `<svg:rect>` and lowercase tags are native; `<motion.div>` is a component.
    if (
      name.type !== 'JSXIdentifier' ||
      (node.name.type === 'JSXIdentifier' && !/^[A-Z]/.test(name.name))
    ) {
      return kinds.has('element') ? 'element' : null;
    }
    if (kinds.has('tasty') && ctx.isTastyJSXComponent(node, name.name))
      return 'tasty';
    return kinds.has('component') ? 'component' : null;
  }

  return jsxElementPropListeners(ctx, classify, check);
}

const TASTY_ONLY = new Set<JSXElementKind>(['tasty']);

/** Inspect explicit props and inline object spreads on recognized Tasty components. */
export function tastyComponentPropListeners(
  ctx: TastyContext,
  check: (name: string, node: JSXPropNode) => void,
) {
  return jsxPropListeners(ctx, TASTY_ONLY, (name, node) => check(name, node));
}

/**
 * Inspect the visible keys of the options object a `tasty()` call takes:
 * `tasty({ ... })` or `tasty(Base, { ... })`. The keys a component takes as
 * default props (`className`, `style`) reach every instance.
 */
export function tastyOptionListeners(
  ctx: TastyContext,
  check: (name: string, node: TSESTree.Property) => void,
) {
  return {
    CallExpression(node: TSESTree.CallExpression) {
      const args = node.arguments;
      if (
        args.length < 1 ||
        args.length > 2 ||
        args[0].type === 'SpreadElement'
      )
        return;
      if (ctx.isTastyCall(node)?.importedName !== 'tasty') return;
      const options = args[args.length - 1];
      if (options.type !== 'SpreadElement') visitInlineObject(options, check);
    },
  };
}

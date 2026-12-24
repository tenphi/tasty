import type { TSESTree } from '@typescript-eslint/utils';
import type { TastyContext } from './context.js';
import { KNOWN_CSS_PROPERTIES, KNOWN_TASTY_PROPERTIES } from './constants.js';
import { getStringValue, objectEntries, unwrapExpression } from './utils.js';

interface ValueListenerOptions {
  /**
   * Objects whose keys declare tokens, for the rules that check that a token
   * exists: every style object, and the `tokens` and `replaceTokens` of
   * `configure()`.
   */
  onDeclarations?: (node: TSESTree.ObjectExpression) => void;
  /** Rewrites that depend on Tasty semantics need evidence beyond the prop name. */
  requireTastyJSX?: boolean;
  /** Deferred checks run after all declarations have been collected. */
  onProgramExit?: () => void;
}

/** Visit visible values without evaluating bindings, calls, or interpolations. */
export function styleValueListeners(
  ctx: TastyContext,
  check: (property: string, node: TSESTree.Node) => void,
  options: ValueListenerOptions = {},
) {
  function visit(
    property: string,
    node: TSESTree.Node,
    attribute?: TSESTree.JSXAttribute,
  ): void {
    node = unwrapExpression(node);
    if (node.type === 'ObjectExpression') {
      // A property value object is a state map, never a sub-element here.
      for (const prop of node.properties) {
        if (prop.type === 'Property' && !prop.computed) {
          const value = unwrapExpression(prop.value);
          if (value.type !== 'ObjectExpression')
            visit(property, value, attribute);
        }
      }
    } else if (node.type === 'ConditionalExpression') {
      visit(property, node.consequent, attribute);
      visit(property, node.alternate, attribute);
    } else if (node.type === 'LogicalExpression') {
      const left = unwrapExpression(node.left);
      const str = getStringValue(left);
      const known = left.type === 'Literal' || str !== null;
      const value = left.type === 'Literal' ? left.value : str;
      if (node.operator === '&&') {
        // The left operand can only be the result when it is falsy.
        if (!known || value) visit(property, node.right, attribute);
      } else if (known) {
        visit(
          property,
          node.operator === '??'
            ? value == null
              ? node.right
              : left
            : value
              ? left
              : node.right,
          attribute,
        );
      } else {
        visit(property, node.left, attribute);
        visit(property, node.right, attribute);
      }
    } else {
      const visible =
        node.type === 'Literal' ||
        node.type === 'JSXAttribute' ||
        getStringValue(node) !== null ||
        (node.type === 'UnaryExpression' && node.argument.type === 'Literal');
      // Opaque values cannot produce a value diagnostic; avoid a compiler pass.
      if (attribute && visible && !ctx.checksJSXPropValue(attribute)) return;
      check(property, node);
    }
  }

  function visitStyles(styles: TSESTree.Node): void {
    for (const { name, value } of objectEntries(styles)) {
      if (name === '@keyframes') {
        for (const { value: steps } of objectEntries(value)) visitSteps(steps);
      }
      if (/^[A-Z@&]/.test(name) || name === '$') continue;
      visit(name, value);
    }
  }

  /** Each step of a `@keyframes` rule holds styles. */
  function visitSteps(steps: TSESTree.Node): void {
    for (const { value: step } of objectEntries(steps)) visitStyles(step);
  }

  return {
    'Program:exit'() {
      ctx.finishJSXAnalysis();
      options.onProgramExit?.();
    },
    ImportDeclaration(node: TSESTree.ImportDeclaration) {
      ctx.trackImport(node);
    },
    ObjectExpression(node: TSESTree.ObjectExpression) {
      if (!ctx.isStyleObject(node)) return;
      options.onDeclarations?.(node);
      visitStyles(node);
    },
    CallExpression(node: TSESTree.CallExpression) {
      ctx.getKeyframesSteps(node).forEach(visitSteps);
      if (ctx.isTastyCall(node)?.importedName !== 'configure') return;
      for (const { name, value } of objectEntries(node.arguments[0])) {
        if (name !== 'tokens' && name !== 'replaceTokens') continue;
        if (value.type === 'ObjectExpression') options.onDeclarations?.(value);
      }
    },
    JSXAttribute(node: TSESTree.JSXAttribute) {
      if (node.name.type !== 'JSXIdentifier') return;
      const key = node.name.name;
      if (
        !KNOWN_TASTY_PROPERTIES.has(key) &&
        !KNOWN_CSS_PROPERTIES.has(key) &&
        !ctx.config.styles.includes(key)
      )
        return;

      const opening = node.parent;
      if (opening?.type !== 'JSXOpeningElement') return;
      let tag = opening.name;
      while (tag.type === 'JSXMemberExpression') tag = tag.object;
      // Native HTML/SVG attributes contain CSS, not Tasty's value language.
      if (tag.type !== 'JSXIdentifier' || !/^[A-Z]/.test(tag.name)) return;
      // A `tasty({ ... })` element passes the props it does not take as styles
      // on to its DOM element or `as` component, untouched.
      const styleProps = ctx.tastyElementStyleProps(opening);
      if (styleProps && !styleProps.has(key)) return;
      // Without prop types, a third-party component is taken to own its props.
      if (!ctx.typeAwareJSX && ctx.isExternalJSXElement(opening)) return;
      if (options.requireTastyJSX && !ctx.isTastyJSXComponent(node, tag.name))
        return;

      const value =
        node.value?.type === 'JSXExpressionContainer'
          ? node.value.expression
          : node.value;
      if (value) visit(key, value, node);
      else visit(key, node, node); // A bare JSX attribute means boolean true.
    },
  };
}

/** Adapt a node listener to the string-only rules. */
export function stringStyleValueListeners(
  ctx: TastyContext,
  check: (value: string, node: TSESTree.Node, property: string) => void,
  options: ValueListenerOptions = {},
) {
  return styleValueListeners(
    ctx,
    (property, node) => {
      const value = getStringValue(node);
      if (value !== null) check(value, node, property);
    },
    options,
  );
}

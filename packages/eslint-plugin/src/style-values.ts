import type { TSESTree } from '@typescript-eslint/utils';
import type { TastyContext } from './context.js';
import { KNOWN_CSS_PROPERTIES, KNOWN_TASTY_PROPERTIES } from './constants.js';
import { isSelectorKey } from './parsers/state-key-parser.js';
import { INHERIT_VALUE } from './tasty-source.js';
import {
  getKeyName,
  getStringValue,
  isUndefined,
  objectEntries,
  unwrapExpression,
} from './utils.js';

interface ValueListenerOptions {
  /**
   * Gets each key that can declare a token, for the rules that check that a
   * token exists: the keys of every style object, of keyframe steps and of
   * property definitions, those of `tokens` in `configure()`, on an element and
   * in the options of a component, the tokens of its `tokenProps` and of an
   * inline `style`, and the name in `useProperty()`.
   */
  onDeclaration?: (name: string) => void;
  /** Rewrites that depend on Tasty semantics need evidence beyond the prop name. */
  requireTastyJSX?: boolean;
  /** Deferred checks run after all declarations have been collected. */
  onProgramExit?: () => void;
}

/**
 * Visit visible values without evaluating bindings, calls, or interpolations.
 * `state` is the entry of the state map that the value is in, and `prop` the
 * JSX prop.
 */
export function styleValueListeners(
  ctx: TastyContext,
  check: (
    property: string,
    node: TSESTree.Node,
    state?: TSESTree.Property,
    prop?: TSESTree.JSXAttribute,
  ) => void,
  options: ValueListenerOptions = {},
) {
  function visit(
    property: string,
    node: TSESTree.Node,
    attribute?: TSESTree.JSXAttribute,
    state?: TSESTree.Property,
  ): void {
    node = unwrapExpression(node);
    if (node.type === 'ObjectExpression') {
      // A property value object is a state map, never a sub-element here.
      for (const prop of node.properties) {
        if (prop.type === 'Property' && !prop.computed) {
          const value = unwrapExpression(prop.value);
          if (value.type !== 'ObjectExpression')
            visit(property, value, attribute, prop);
        }
      }
    } else if (node.type === 'ConditionalExpression') {
      visit(property, node.consequent, attribute, state);
      visit(property, node.alternate, attribute, state);
    } else if (node.type === 'LogicalExpression') {
      const left = unwrapExpression(node.left);
      const str = getStringValue(left);
      const known = left.type === 'Literal' || str !== null;
      const value = left.type === 'Literal' ? left.value : str;
      if (node.operator === '&&') {
        // The left operand can only be the result when it is falsy.
        if (!known || value) visit(property, node.right, attribute, state);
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
          state,
        );
      } else {
        visit(property, node.left, attribute, state);
        visit(property, node.right, attribute, state);
      }
    } else {
      const visible =
        node.type === 'Literal' ||
        node.type === 'JSXAttribute' ||
        isUndefined(node) ||
        getStringValue(node) !== null ||
        (node.type === 'UnaryExpression' && node.argument.type === 'Literal');
      // Opaque values cannot produce a value diagnostic; avoid a compiler pass.
      if (attribute && visible && !ctx.checksJSXPropValue(attribute)) return;
      check(property, node, state, attribute);
    }
  }

  function declareKeys(node: TSESTree.Node): void {
    if (!options.onDeclaration) return;
    for (const { name } of objectEntries(node)) options.onDeclaration(name);
  }

  /** The `tokens` of an element or a component. */
  function declareTokens(node: TSESTree.Node): void {
    for (const name of literalKeys(node)) options.onDeclaration?.(name);
  }

  /** In an inline `style`, `--size` sets `$size`, `--accent-color` `#accent`. */
  function declareInlineStyle(node: TSESTree.Node): void {
    for (const name of literalKeys(node)) {
      if (!name.startsWith('--')) continue;
      options.onDeclaration?.(`$${name.slice(2)}`);
      if (/^--.+-color$/.test(name))
        options.onDeclaration?.(`#${name.slice(2, -6)}`);
    }
  }

  /**
   * The tokens that props stand for: `{ size: '$card-size' }`, or a list, where
   * `progress` is `$progress` and `accentColor` is `#accent`.
   */
  function declareTokenProps(node: TSESTree.Node): void {
    if (node.type === 'ArrayExpression') {
      for (const item of node.elements) {
        const name = item && getStringValue(unwrapExpression(item));
        if (name)
          options.onDeclaration?.(
            /.Color$/.test(name) ? `#${name.slice(0, -5)}` : `$${name}`,
          );
      }
    }
    for (const { value } of objectEntries(node)) {
      const name = getStringValue(value);
      if (name) options.onDeclaration?.(name);
    }
  }

  function visitStyles(styles: TSESTree.Node): void {
    declareKeys(styles);
    for (const { name, value } of objectEntries(styles)) {
      if (name === '@keyframes') {
        for (const { value: steps } of objectEntries(value)) visitSteps(steps);
      }
      if (name === '@property') declareKeys(value);
      if (/^[A-Z@]/.test(name) || name === '$') continue;
      // `no-nested-selector` reports the key, and the styles in it are styles.
      if (isSelectorKey(name)) visitStyles(value);
      else visit(name, value);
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
      if (ctx.isStyleObject(node)) visitStyles(node);
    },
    CallExpression(node: TSESTree.CallExpression) {
      ctx.getKeyframesSteps(node).forEach(visitSteps);
      const callee = ctx.isTastyCall(node)?.importedName;
      if (callee === 'useProperty') {
        const name = node.arguments[0] && getStringValue(node.arguments[0]);
        if (name) options.onDeclaration?.(name);
      }
      if (
        callee === 'tasty' ||
        (callee && ctx.config.styleFunctions[callee]?.kind === 'options')
      ) {
        for (const { name, value } of node.arguments.flatMap(objectEntries)) {
          if (name === 'tokens') declareTokens(value);
          if (name === 'tokenProps') declareTokenProps(value);
        }
      }
      if (callee !== 'configure') return;
      for (const { name, value } of objectEntries(node.arguments[0])) {
        if (/^(?:tokens|replaceTokens|properties)$/.test(name))
          declareKeys(value);
      }
    },
    JSXAttribute(node: TSESTree.JSXAttribute) {
      if (node.value?.type === 'JSXExpressionContainer') {
        const { expression } = node.value;
        if (node.name.name === 'tokens') declareTokens(expression);
        if (node.name.name === 'style') declareInlineStyle(expression);
      }

      const prop = readStyleProp(ctx, node);
      if (!prop) return;
      if (options.requireTastyJSX && !ctx.isTastyJSXComponent(node, prop.tag))
        return;

      // A bare JSX attribute means boolean true.
      visit(prop.name, prop.value ?? node, node);
    },
  };
}

/** The keys of an object, also those in brackets, as `['--size' as string]`. */
function literalKeys(node: TSESTree.Node): string[] {
  const object = unwrapExpression(node);
  if (object.type !== 'ObjectExpression') return [];
  return object.properties.flatMap((prop) => {
    if (prop.type !== 'Property') return [];
    const name = prop.computed
      ? getStringValue(unwrapExpression(prop.key))
      : getKeyName(prop.key);
    return name ?? [];
  });
}

/**
 * The style, the value and the root of the tag of a JSX prop that is a style by
 * its name, such as `fill` in `<UI.Box fill="#dark">`. Null for other props.
 */
export function readStyleProp(
  ctx: TastyContext,
  node: TSESTree.JSXAttribute,
): { name: string; value: TSESTree.Node | null; tag: string } | null {
  if (node.name.type !== 'JSXIdentifier') return null;
  const name = node.name.name;
  if (
    !KNOWN_TASTY_PROPERTIES.has(name) &&
    !KNOWN_CSS_PROPERTIES.has(name) &&
    !ctx.config.styles.includes(name)
  )
    return null;

  const opening = node.parent;
  if (opening?.type !== 'JSXOpeningElement') return null;
  let tag = opening.name;
  while (tag.type === 'JSXMemberExpression') tag = tag.object;
  // Native HTML/SVG attributes contain CSS, not Tasty's value language.
  if (tag.type !== 'JSXIdentifier' || !/^[A-Z]/.test(tag.name)) return null;
  // A `tasty({ ... })` element passes the props it does not take as styles
  // on to its DOM element or `as` component, untouched.
  const styleProps = ctx.tastyElementStyleProps(opening);
  if (styleProps && !styleProps.has(name)) return null;
  // Without prop types, a third-party component is taken to own its props.
  if (!ctx.typeAwareJSX && ctx.isExternalJSXElement(opening)) return null;

  const value =
    node.value?.type === 'JSXExpressionContainer'
      ? node.value.expression
      : node.value;
  return { name, value, tag: tag.name };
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
      // The value of the base, which has no words to check here.
      if (value === null || value === INHERIT_VALUE) return;
      check(value, node, property);
    },
    options,
  );
}

import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import { getKeyName, unwrapExpression, valueDefinition } from '../utils.js';
import type { JSXPropNode } from './tasty-component-props.js';
import { tastyComponentPropListeners } from './tasty-component-props.js';

type MessageIds = 'noStylesProp';

type FunctionNode =
  | TSESTree.ArrowFunctionExpression
  | TSESTree.FunctionDeclaration
  | TSESTree.FunctionExpression;

/**
 * The props `tasty(Component, …)` merges with the instance's value: `styles`
 * and every name that ends in `Styles`, as core's `createExtensionResolver()`
 * checks them.
 */
function isMergedStylesProp(name: string | null): boolean {
  return name !== null && (name === 'styles' || name.endsWith('Styles'));
}

function isComponentName(name: string): boolean {
  return /^[A-Z]/.test(name);
}

/** `forwardRef`, `memo`, `React.forwardRef` or `React.memo`. */
function isComponentWrapper(callee: TSESTree.Node): boolean {
  const name =
    callee.type === 'Identifier'
      ? callee.name
      : callee.type === 'MemberExpression' && !callee.computed
        ? getKeyName(callee.property)
        : null;
  return name === 'forwardRef' || name === 'memo';
}

/**
 * A function component: a capitalized function, a function assigned to a
 * capitalized `const`, or one passed to `forwardRef()` or `memo()`.
 */
function isFunctionComponent(fn: FunctionNode): boolean {
  if (fn.id && isComponentName(fn.id.name)) return true;
  if (fn.type === 'FunctionDeclaration') return false;
  let child: TSESTree.Node = fn;
  let parent = fn.parent;
  let wrapped = false;
  while (parent) {
    if (
      parent.type === 'CallExpression' &&
      parent.arguments[0] === child &&
      isComponentWrapper(parent.callee)
    ) {
      wrapped = true;
    } else if (
      parent.type !== 'TSAsExpression' &&
      parent.type !== 'TSSatisfiesExpression' &&
      parent.type !== 'TSNonNullExpression'
    ) {
      break;
    }
    child = parent;
    parent = parent.parent;
  }
  if (
    parent?.type === 'VariableDeclarator' &&
    parent.init === child &&
    parent.id.type === 'Identifier' &&
    isComponentName(parent.id.name)
  ) {
    return true;
  }
  return wrapped;
}

/** A function's first parameter, without its default value. */
function propsParameter(fn: FunctionNode): TSESTree.Node | null {
  const param = fn.params[0];
  if (!param) return null;
  return param.type === 'AssignmentPattern' ? param.left : param;
}

export default createRule<[], MessageIds>({
  name: 'no-styles-prop',
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Prefer tokens, mods, and styled wrappers over instance styles on Tasty components',
    },
    messages: {
      noStylesProp:
        "Avoid the 'styles' prop on Tasty components. Use 'tokens' for dynamic values, 'mods' for state changes, exposed style props or variants, or a wrapper with tasty(Component, { styles: ... }). A component may pass on a 'styles' or '*Styles' prop it received. For an edge case that requires instance overrides, explicitly disable tasty/no-styles-prop for this usage with an ESLint comment and a reason.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    /**
     * The function component whose props parameter binds `id`, with that
     * binding, or null. A parameter the component reassigns no longer holds
     * the prop it received.
     */
    function propsBinding(
      id: TSESTree.Identifier,
    ): { fn: FunctionNode; name: TSESTree.Identifier } | null {
      let scope: ReturnType<typeof context.sourceCode.getScope> | null =
        context.sourceCode.getScope(id);
      while (scope && !scope.set.has(id.name)) scope = scope.upper;
      const variable = scope?.set.get(id.name);
      const def = variable ? valueDefinition(variable) : null;
      if (!variable || def?.type !== 'Parameter') return null;
      const fn = def.node as TSESTree.Node;
      if (
        fn.type !== 'ArrowFunctionExpression' &&
        fn.type !== 'FunctionDeclaration' &&
        fn.type !== 'FunctionExpression'
      ) {
        return null;
      }
      if (!isFunctionComponent(fn)) return null;
      const name = def.name as TSESTree.Identifier;
      for (const reference of variable.references) {
        if (reference.isWrite() && reference.identifier !== name) return null;
      }
      return { fn, name };
    }

    /**
     * The name of the prop that `value` passes on: a property of the
     * component's destructured props (`({ inputBoxStyles }) => …`, renamed or
     * with a default) or a member of its props parameter (`props.styles`).
     */
    function forwardedPropName(value: TSESTree.Node): string | null {
      if (value.type === 'ChainExpression') value = value.expression;

      if (value.type === 'Identifier') {
        const binding = propsBinding(value);
        if (!binding) return null;
        const pattern = propsParameter(binding.fn);
        if (pattern?.type !== 'ObjectPattern') return null;
        for (const prop of pattern.properties) {
          if (prop.type !== 'Property') continue;
          const bound =
            prop.value.type === 'AssignmentPattern'
              ? prop.value.left
              : prop.value;
          if (bound !== binding.name) continue;
          if (!prop.computed) return getKeyName(prop.key);
          const key = unwrapExpression(prop.key);
          return key.type === 'Literal' ? getKeyName(key) : null;
        }
        return null;
      }

      if (value.type === 'MemberExpression') {
        const object = unwrapExpression(value.object);
        if (object.type !== 'Identifier') return null;
        const binding = propsBinding(object);
        if (!binding || propsParameter(binding.fn) !== binding.name) {
          return null;
        }
        if (!value.computed) return getKeyName(value.property);
        const property = unwrapExpression(value.property);
        return property.type === 'Literal' ? getKeyName(property) : null;
      }

      return null;
    }

    /** The attribute's or the spread key's value expression. */
    function propValue(node: JSXPropNode): TSESTree.Node | null {
      if (node.type === 'Property') return unwrapExpression(node.value);
      if (node.value?.type !== 'JSXExpressionContainer') return null;
      const expression = node.value.expression;
      return expression.type === 'JSXEmptyExpression'
        ? null
        : unwrapExpression(expression);
    }

    return tastyComponentPropListeners(ctx, (name, node) => {
      if (name !== 'styles') return;
      const value = propValue(node);
      if (value && isMergedStylesProp(forwardedPropName(value))) return;
      context.report({ node, messageId: 'noStylesProp' });
    });
  },
});

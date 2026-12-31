import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext, styleObjectListeners } from '../context.js';
import {
  outlineOf,
  pseudoElementIndex,
  splitSelectorsSafely,
} from '../tasty-source.js';
import { affixWarnings } from '../tasty-warnings.js';
import { getKeyName, getStringValue, unwrapExpression } from '../utils.js';

type MessageIds =
  | 'invalidName'
  | 'invalidAffix'
  | 'subElementNotObject'
  | 'subElementTargetsRoot'
  | 'vendorProperty';

function staticKey(prop: TSESTree.Property): string | null {
  return prop.computed
    ? getStringValue(unwrapExpression(prop.key))
    : getKeyName(prop.key);
}

/** Expressions whose result is visibly not an object, as named in a report. */
const NON_OBJECT_EXPRESSIONS = new Map<string, string>([
  ['TemplateLiteral', 'a string'],
  ['ArrayExpression', 'an array'],
  ['ArrowFunctionExpression', 'a function'],
  ['FunctionExpression', 'a function'],
  ['ClassExpression', 'a class'],
  ['UnaryExpression', 'a primitive value'],
  ['BinaryExpression', 'a primitive value'],
  ['UpdateExpression', 'a number'],
]);

/**
 * The item of a `$` that selects the containing element itself: `&:hover`, and
 * not `& > a` or `&::before`.
 */
function rootItem(affix: string): string | undefined {
  return splitSelectorsSafely(affix)
    .map((item) => item.trim())
    .find(
      (item) =>
        item[0] === '&' &&
        pseudoElementIndex(item) === item.length &&
        !/[\s>+~]/.test(outlineOf(item).replace(/\[[^\]]*\]/g, '')),
    );
}

export default createRule<[], MessageIds>({
  name: 'valid-sub-element',
  meta: {
    type: 'problem',
    docs: {
      description: 'Validate sub-element names, values and selector targets',
    },
    messages: {
      invalidName:
        "Sub-element '{{name}}' must start with an uppercase letter and contain only letters and digits.",
      invalidAffix: '{{warning}}',
      subElementNotObject:
        "Sub-element '{{name}}' value must be a style object, not {{type}}.",
      vendorProperty:
        "'{{name}}' starts with an uppercase letter, so Tasty reads it as a sub-element. For the CSS property, write '{{property}}'.",
      subElementTargetsRoot:
        "Sub-element '{{name}}' selector '{{selector}}' styles the containing element instead of a sub-element. Use property state maps in that containing scope, or a descendant '$' selector such as 'h1'. Pseudo-elements such as '&::before' are allowed.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);
    const visited = new WeakSet<TSESTree.ObjectExpression>();

    function checkName(prop: TSESTree.Property, name: string) {
      if (!/^[A-Z][a-zA-Z0-9]*$/.test(name)) {
        context.report({
          node: prop.key,
          messageId: 'invalidName',
          data: { name },
        });
      }
    }

    function checkElements(call: TSESTree.CallExpression) {
      if (ctx.isTastyCall(call)?.importedName !== 'tasty') return;
      const arg = call.arguments.at(-1);
      if (!arg) return;
      const options = unwrapExpression(arg);
      if (options.type !== 'ObjectExpression') return;
      for (const prop of options.properties) {
        if (prop.type !== 'Property' || staticKey(prop) !== 'elements')
          continue;
        const elements = unwrapExpression(prop.value);
        if (elements.type !== 'ObjectExpression') continue;
        for (const element of elements.properties) {
          if (element.type !== 'Property') continue;
          const name = staticKey(element);
          if (name !== null) checkName(element, name);
        }
      }
    }

    function checkAffix(name: string, node: TSESTree.ObjectExpression) {
      for (const prop of node.properties) {
        if (prop.type !== 'Property' || staticKey(prop) !== '$') continue;
        const selector = getStringValue(unwrapExpression(prop.value));
        if (selector === null) continue;
        const [warning] = affixWarnings(name, selector);
        if (warning) {
          context.report({
            node: prop.value,
            messageId: 'invalidAffix',
            data: { warning },
          });
          continue;
        }
        const item = rootItem(selector);
        if (item === undefined) continue;
        context.report({
          node: prop.value,
          messageId: 'subElementTargetsRoot',
          data: { name, selector: item },
        });
      }
    }

    /**
     * What to name in the report when a value can never be a style object, or
     * `null` when it might be one or is `false` or `null`. Both disable the
     * sub-element, and in a later `mergeStyles` layer or a `styles` prop they
     * remove the one below; `undefined` (`void 0`) leaves it as it is.
     * A `const` binding is followed to what it names; any other binding, member
     * or call is opaque, and Tasty accepts a reference to a style object there.
     */
    function nonObjectType(
      node: TSESTree.Node,
      seen: Set<TSESTree.Node>,
    ): string | null {
      node = unwrapExpression(node);
      if (node.type === 'Literal') {
        if ('regex' in node && node.regex) return 'a regular expression';
        if (node.value === false || node.value === null) return null;
        return `a ${typeof node.value}`;
      }
      if (node.type === 'UnaryExpression' && node.operator === 'void') {
        return null;
      }
      if (node.type === 'Identifier') {
        if (seen.has(node)) return null;
        seen.add(node);
        let scope: ReturnType<typeof context.sourceCode.getScope> | null =
          context.sourceCode.getScope(node);
        while (scope && !scope.set.has(node.name)) scope = scope.upper;
        const variable = scope?.set.get(node.name);
        const def = variable?.defs.length === 1 ? variable.defs[0] : undefined;
        if (
          def?.type !== 'Variable' ||
          def.parent.kind !== 'const' ||
          !def.node.init
        ) {
          return null;
        }
        const init = unwrapExpression(def.node.init);
        return init.type === 'ObjectExpression'
          ? null
          : nonObjectType(init, seen);
      }
      return NON_OBJECT_EXPRESSIONS.get(node.type) ?? null;
    }

    // Recurse only through owned sub-elements. Some shared/JSX listeners match
    // just the root, and descriptor objects and state maps are not styles.
    function checkStyleObject(node: TSESTree.ObjectExpression) {
      if (visited.has(node)) return;
      visited.add(node);

      for (const prop of node.properties) {
        if (prop.type !== 'Property') continue;

        const key = staticKey(prop);
        if (key === null || !ctx.isSubElementKey(key)) continue;
        checkName(prop, key);

        const value = unwrapExpression(prop.value);
        if (value.type === 'ObjectExpression') {
          checkAffix(key, value);
          checkStyleObject(value);
        } else {
          const valueType = nonObjectType(value, new Set());
          if (valueType === null) continue;

          if (/^(Webkit|Moz)[A-Z]/.test(key)) {
            context.report({
              node: prop.key,
              messageId: 'vendorProperty',
              data: {
                name: key,
                property: key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`),
              },
            });
            continue;
          }

          context.report({
            node: prop.value,
            messageId: 'subElementNotObject',
            data: { name: key, type: valueType },
          });
        }
      }
    }

    function handleStyleObject(node: TSESTree.ObjectExpression) {
      if (ctx.isStyleObject(node)) checkStyleObject(node);
    }

    return {
      ImportDeclaration(node) {
        ctx.trackImport(node);
      },
      CallExpression: checkElements,
      ...styleObjectListeners(handleStyleObject),
    };
  },
});

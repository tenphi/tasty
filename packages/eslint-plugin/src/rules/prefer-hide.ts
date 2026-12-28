import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext, styleObjectListeners } from '../context.js';
import { visibleKeys } from '../fix-utils.js';
import { getKeyName, getStringValue } from '../utils.js';

type MessageIds = 'preferHide';

function isNone(value: string): boolean {
  return value.trim().toLowerCase() === 'none';
}

export default createRule<[], MessageIds>({
  name: 'prefer-hide',
  meta: {
    type: 'suggestion',
    fixable: 'code',
    docs: {
      description:
        "Suggest hide: true instead of display: 'none' for Tasty's display/hide priority handling",
    },
    messages: {
      preferHide:
        "Use 'hide: true' instead of \"display: 'none'\" so it composes with Tasty's display/hide priority handling.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    function handleStyleObject(node: TSESTree.ObjectExpression) {
      if (!ctx.isStyleObject(node)) return;

      for (const prop of node.properties) {
        if (prop.type !== 'Property' || prop.computed) continue;

        const key = getKeyName(prop.key);
        if (key !== 'display') continue;

        const str = getStringValue(prop.value);
        if (str) {
          if (isNone(str)) {
            context.report({
              node: prop.value,
              messageId: 'preferHide',
              fix(fixer) {
                const keys = visibleKeys(node);
                if (!keys || keys.includes('hide')) return null;
                return [
                  fixer.replaceText(prop.key, 'hide'),
                  fixer.replaceText(prop.value, 'true'),
                ];
              },
            });
          }
          continue;
        }

        if (prop.value.type === 'ObjectExpression') {
          for (const stateProp of prop.value.properties) {
            if (stateProp.type !== 'Property') continue;
            const stateStr = getStringValue(stateProp.value);
            if (stateStr && isNone(stateStr)) {
              context.report({
                node: stateProp.value,
                messageId: 'preferHide',
              });
            }
          }
        }
      }
    }

    return {
      ImportDeclaration(node) {
        ctx.trackImport(node);
      },
      ...styleObjectListeners(handleStyleObject),
    };
  },
});

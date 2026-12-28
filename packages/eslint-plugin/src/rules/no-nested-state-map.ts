import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext, styleObjectListeners } from '../context.js';
import { nestedMapWarnings } from '../tasty-warnings.js';
import { getKeyName, objectEntries, unwrapExpression } from '../utils.js';

type MessageIds = 'nestedStateMap';

export default createRule<[], MessageIds>({
  name: 'no-nested-state-map',
  meta: {
    type: 'problem',
    docs: {
      description: 'Prevent state mapping objects inside state mapping objects',
    },
    messages: {
      nestedStateMap: '{{warning}}',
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
        if (key === null) continue;

        // Skip sub-elements and special keys
        if (/^[A-Z@&]/.test(key)) continue;

        // If value is an object (state map), check for nested objects
        if (prop.value.type !== 'ObjectExpression') continue;
        if (ctx.isStateBlock(prop)) continue;

        for (const state of prop.value.properties) {
          if (state.type !== 'Property') continue;
          const value = unwrapExpression(state.value);
          if (value.type !== 'ObjectExpression') continue;
          const name =
            (state.computed ? null : getKeyName(state.key)) ??
            context.sourceCode.getText(state.key);
          const nested = objectEntries(value).map((entry) => entry.name);
          for (const warning of nestedMapWarnings(key, name, nested)) {
            context.report({
              node: value,
              messageId: 'nestedStateMap',
              data: { warning },
            });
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

import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext, styleObjectListeners } from '../context.js';
import { getKeyName } from '../utils.js';
import { isSelectorKey, isStateNotation } from '../parsers/state-key-parser.js';

type MessageIds = 'unknownProperty' | 'stateBlock';

export default createRule<[], MessageIds>({
  name: 'known-property',
  meta: {
    type: 'problem',
    docs: {
      description:
        'Warn when a style property name is not recognized as a valid tasty or CSS property',
    },
    messages: {
      unknownProperty:
        "Unknown style property '{{name}}'. Check the spelling or use a valid Tasty/CSS property.",
      stateBlock:
        "'{{name}}' is neither a style nor a sub-element. A state goes into the value of each style, such as fill: { _: '#white', hovered: '#gray' }. The name of a sub-element starts with a capital letter.",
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

        // `valid-styles-structure` reports a key that can only be a state, and
        // `no-nested-selector` a selector.
        if (ctx.isStyleKey(key) || isStateNotation(key) || isSelectorKey(key))
          continue;

        context.report({
          node: prop.key,
          messageId: ctx.isStateBlock(prop) ? 'stateBlock' : 'unknownProperty',
          data: { name: key },
        });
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

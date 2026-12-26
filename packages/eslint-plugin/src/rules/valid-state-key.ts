import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext, styleObjectListeners } from '../context.js';
import { getKeyName, getStringValue, unwrapExpression } from '../utils.js';
import {
  isUnconditionalState,
  parseStateKey,
} from '../parsers/state-key-parser.js';
import { readStyleProp } from '../style-values.js';
import { OLD_DEFAULT_STATE } from '../tasty-source.js';

type MessageIds = 'invalidStateKey' | 'oldDefaultState' | 'unknownAlias';

export default createRule<[], MessageIds>({
  name: 'valid-state-key',
  meta: {
    type: 'problem',
    docs: {
      description: 'Validate state key syntax in style mapping objects',
    },
    messages: {
      invalidStateKey: '{{reason}}',
      oldDefaultState:
        "The state key '' is from Tasty 3. The default state is '_' now, and the fallback floor, '_' before, is '__'. Run `npx tastyle migrate` to rename both in all your styles.",
      unknownAlias:
        "Unknown state alias '{{alias}}'. Configured aliases: {{known}}.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    /** `localAliases` is null where the styles that define them are unknown. */
    function checkStateKey(
      key: string,
      keyNode: TSESTree.Node,
      localAliases: string[] | null,
    ): void {
      // No fix: with `''` renamed, a `_` next to it changes its meaning, and a
      // later run can't tell which maps are done.
      if (key === OLD_DEFAULT_STATE) {
        context.report({ node: keyNode, messageId: 'oldDefaultState' });
        return;
      }

      const result = parseStateKey(key);

      // Report all parse/validation errors
      for (const error of result.errors) {
        context.report({
          node: keyNode,
          messageId: 'invalidStateKey',
          data: { reason: error.message },
        });
      }

      if (!localAliases) return;

      // Check aliases against config and local definitions
      const allKnown = [...ctx.config.states, ...localAliases];
      if (allKnown.length > 0) {
        for (const alias of result.referencedAliases) {
          if (!allKnown.includes(alias)) {
            context.report({
              node: keyNode,
              messageId: 'unknownAlias',
              data: {
                alias,
                known: allKnown.join(', '),
              },
            });
          }
        }
      }
    }

    function stateKeysOf(map: TSESTree.ObjectExpression) {
      return map.properties.flatMap((prop) => {
        if (prop.type !== 'Property') return [];
        const key = !prop.computed
          ? getKeyName(prop.key)
          : getStringValue(prop.key);
        return key === null ? [] : [{ key, node: prop.key }];
      });
    }

    /** The state maps that a value can be: `wide ? { … } : '1x'`. */
    function stateMapsOf(value: TSESTree.Node): TSESTree.ObjectExpression[] {
      const node = unwrapExpression(value);
      if (node.type === 'ObjectExpression') return [node];
      if (node.type === 'ConditionalExpression')
        return [node.consequent, node.alternate].flatMap(stateMapsOf);
      if (node.type === 'LogicalExpression')
        return [node.left, node.right].flatMap(stateMapsOf);
      return [];
    }

    function handleStyleObject(node: TSESTree.ObjectExpression) {
      if (!ctx.isStyleObject(node)) return;

      const localAliases = ctx.getLocalStateAliases(node);

      for (const prop of node.properties) {
        if (prop.type !== 'Property' || prop.computed) continue;

        const key = getKeyName(prop.key);
        if (key === null) continue;

        if (/^[A-Z]/.test(key) || key.startsWith('@') || key.startsWith('&'))
          continue;

        if (prop.value.type !== 'ObjectExpression') continue;
        if (ctx.isStateBlock(prop)) continue;

        for (const state of stateKeysOf(prop.value))
          checkStateKey(state.key, state.node, localAliases);
      }
    }

    function handleStyleProp(node: TSESTree.JSXAttribute) {
      const value = readStyleProp(ctx, node)?.value;

      for (const map of value ? stateMapsOf(value) : []) {
        const states = stateKeysOf(map);
        // `<Table columns={{ 'First name': 1 }} />`: a prop with the name of a
        // style can hold another object, also when Tasty wraps the component.
        // The default state shows a state map.
        const isStateMap =
          states.some(({ key }) => isUnconditionalState(key)) ||
          ctx.tastyElementStyleProps(node.parent as TSESTree.JSXOpeningElement);
        if (!isStateMap || !ctx.checksJSXPropValue(node)) continue;

        // The styles of the component can define aliases of their own.
        for (const state of states) checkStateKey(state.key, state.node, null);
      }
    }

    return {
      ImportDeclaration(node) {
        ctx.trackImport(node);
      },

      ...styleObjectListeners(handleStyleObject),
      JSXAttribute: handleStyleProp,
      'Program:exit'() {
        ctx.finishJSXAnalysis();
      },
    };
  },
});

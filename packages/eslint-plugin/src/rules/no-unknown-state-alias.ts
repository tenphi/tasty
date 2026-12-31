import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import {
  TastyContext,
  stateDefinitions,
  styleObjectListeners,
} from '../context.js';
import { getKeyName, getStringValue } from '../utils.js';
import { parseStateKey } from '../parsers/state-key-parser.js';
import { RESERVED_ALIASES } from '../tasty-source.js';
import { stateKeyWarnings, unknownAliasWarnings } from '../tasty-warnings.js';

type MessageIds = 'unknownAlias';

export default createRule<[], MessageIds>({
  name: 'no-unknown-state-alias',
  meta: {
    type: 'problem',
    docs: {
      description: 'Report a state alias that nothing defines',
    },
    messages: {
      unknownAlias:
        "{{warning}} Lint knows {{known}}. If your app defines another one, add it to 'states' in your tasty config.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    function checkState(
      state: string,
      node: TSESTree.Node,
      known: string[],
    ): void {
      // `valid-state-key` reports a key that has another problem.
      if (!state.includes('@') || stateKeyWarnings(state).length > 0) return;

      // An alias can be anywhere in a key: '@a | b', 'b & @a', '@root(@a)'.
      for (const alias of new Set(parseStateKey(state).referencedAliases)) {
        // `valid-state-key` reports a name that no alias can have.
        if (known.includes(alias) || RESERVED_ALIASES.has(alias)) continue;

        const [warning] = unknownAliasWarnings(state, alias);
        if (!warning) continue;
        context.report({
          node,
          messageId: 'unknownAlias',
          data: { warning, known: known.join(', ') },
        });
      }
    }

    function handleStyleObject(node: TSESTree.ObjectExpression) {
      if (!ctx.isStyleObject(node)) return;

      // The config can be without the aliases of the app, or there is none.
      if (ctx.config.states.length === 0) return;
      const local = ctx.getLocalStateAliases(node);
      if (!local) return;
      const known = [...ctx.config.states, ...local];

      for (const { value, valueNode } of stateDefinitions(node))
        if (value !== null) checkState(value, valueNode, known);

      for (const prop of node.properties) {
        if (prop.type !== 'Property' || prop.computed) continue;

        // Skip sub-elements and special keys
        const key = getKeyName(prop.key);
        if (key === null || /^[A-Z@&]/.test(key)) continue;
        if (prop.value.type !== 'ObjectExpression') continue;

        for (const stateProp of prop.value.properties) {
          if (stateProp.type !== 'Property') continue;
          const state = stateProp.computed
            ? getStringValue(stateProp.key)
            : getKeyName(stateProp.key);
          if (state !== null) checkState(state, stateProp.key, known);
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

import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext, styleObjectListeners } from '../context.js';
import { getKeyName } from '../utils.js';
import {
  DEFAULT_STATE,
  FLOOR_STATE,
  OLD_DEFAULT_STATE,
} from '../tasty-source.js';
import { removePropertyWithComma, movePropertyToIndex } from '../fix-utils.js';

type MessageIds =
  'misplacedDefaultState' | 'misplacedFloorState' | 'redundantDefaultState';

function getStateKeyName(key: TSESTree.Node): string | null {
  if (key.type === 'Identifier') return key.name;
  if (key.type === 'Literal' && typeof key.value === 'string') return key.value;
  return null;
}

export default createRule<[], MessageIds>({
  name: 'valid-default-state-order',
  meta: {
    type: 'suggestion',
    fixable: 'code',
    docs: {
      description:
        "Warn when the default state ('_') or fallback floor ('__') is misplaced or redundant",
    },
    messages: {
      misplacedDefaultState:
        "Default state ('_') in '{{property}}' must be the first key in the state map (or right after the '__' floor when present). Tasty moves it there itself, with a warning in development.",
      misplacedFloorState:
        "Fallback floor ('__') in '{{property}}' must be the first key in the state map, above the default state ('_'). Move it to the top — it is the lowest-priority cascade layer.",
      redundantDefaultState:
        "Default state ('_') in '{{property}}' is redundant when the fallback floor ('__') is the only other state. Remove '_': the floor's value already applies.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    function checkStateMap(
      property: string,
      stateMap: TSESTree.ObjectExpression,
    ): void {
      const stateKeys: {
        key: string;
        node: TSESTree.Property;
      }[] = [];

      for (const prop of stateMap.properties) {
        // A spread can have a key that is written again after it, and that key
        // then keeps the place it has in the spread.
        if (prop.type === 'SpreadElement') break;
        if (prop.computed) continue;
        const stateKey = getStateKeyName(prop.key);
        if (stateKey === null) continue;
        stateKeys.push({ key: stateKey, node: prop });
      }

      // Beside the `''` of Tasty 3, `_` is the floor. valid-state-key reports it.
      if (stateKeys.some((entry) => entry.key === OLD_DEFAULT_STATE)) return;

      const defaultIndex = stateKeys.findIndex(
        (entry) => entry.key === DEFAULT_STATE,
      );
      const floorIndex = stateKeys.findIndex(
        (entry) => entry.key === FLOOR_STATE,
      );

      // 1. Both '_' and '__' present with no other states → '_' is redundant.
      if (
        defaultIndex !== -1 &&
        floorIndex !== -1 &&
        stateMap.properties.length === 2
      ) {
        context.report({
          node: stateKeys[defaultIndex].node.key,
          messageId: 'redundantDefaultState',
          data: { property },
          fix(fixer) {
            return removePropertyWithComma(
              fixer,
              stateKeys[defaultIndex].node,
              context.sourceCode,
            );
          },
        });
        return;
      }

      // 2. '__' present but not first → move it to the top. Re-evaluated next
      //    pass so a misplaced '_' is handled afterwards.
      if (floorIndex !== -1 && floorIndex !== 0) {
        context.report({
          node: stateKeys[floorIndex].node.key,
          messageId: 'misplacedFloorState',
          data: { property },
          fix(fixer) {
            return movePropertyToIndex(
              fixer,
              stateKeys[floorIndex].node,
              0,
              context.sourceCode,
            );
          },
        });
        return;
      }

      // 3. '__' at top, '_' present but not right after it → move '_' to index 1.
      if (floorIndex === 0 && defaultIndex !== -1 && defaultIndex !== 1) {
        context.report({
          node: stateKeys[defaultIndex].node.key,
          messageId: 'misplacedDefaultState',
          data: { property },
          fix(fixer) {
            return movePropertyToIndex(
              fixer,
              stateKeys[defaultIndex].node,
              1,
              context.sourceCode,
            );
          },
        });
        return;
      }

      // 4. No '__', '_' not first → move '_' to the top.
      if (floorIndex === -1 && defaultIndex > 0) {
        context.report({
          node: stateKeys[defaultIndex].node.key,
          messageId: 'misplacedDefaultState',
          data: { property },
          fix(fixer) {
            return movePropertyToIndex(
              fixer,
              stateKeys[defaultIndex].node,
              0,
              context.sourceCode,
            );
          },
        });
      }
    }

    function handleStyleObject(node: TSESTree.ObjectExpression) {
      if (!ctx.isStyleObject(node)) return;

      for (const prop of node.properties) {
        if (prop.type !== 'Property' || prop.computed) continue;

        const key = getKeyName(prop.key);
        if (key === null) continue;
        if (/^[A-Z@&$#]/.test(key)) continue;

        if (prop.value.type !== 'ObjectExpression') continue;
        if (!ctx.isStateMap(prop.value, prop)) continue;

        checkStateMap(key, prop.value);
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

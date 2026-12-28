import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import { stringStyleValueListeners } from '../style-values.js';
import { isValidUnit } from '../utils.js';
import { scanValueWords } from '../value-words.js';

export default createRule<[], 'unknownUnit'>({
  name: 'valid-custom-unit',
  meta: {
    type: 'problem',
    docs: {
      description: 'Validate that custom units in style values are recognized',
    },
    messages: {
      unknownUnit:
        "Unknown unit '{{unit}}' in '{{value}}'. Use a built-in unit (x, r, cr, bw, ow, sf) or a CSS unit, or add '{{unit}}' to 'units' in your tasty config.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    function checkUnitsInValue(value: string, node: TSESTree.Node): void {
      if (ctx.config.units === false) return;

      for (const word of scanValueWords(value)) {
        const match = word.value.match(
          /^[+-]?(?:\d*\.\d+|\d+\.?\d*)(?:e[+-]?\d+)?([a-z][a-z0-9]*)$/i,
        );
        const unit = match?.[1];
        if (!unit || isValidUnit(unit, ctx.config)) continue;
        context.report({
          node,
          messageId: 'unknownUnit',
          data: { unit, value: word.value },
        });
      }
    }

    return stringStyleValueListeners(ctx, (value, node, property) => {
      // A preset is a name, also when it reads as a number with a unit: `2XL`.
      if (property !== 'preset') checkUnitsInValue(value, node);
    });
  },
});

import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import { stringStyleValueListeners } from '../style-values.js';
import { RADIUS_SHAPES } from '../constants.js';
import { replaceStringValue } from '../fix-utils.js';
import { valueWarningsFor } from '../tasty-warnings.js';

type MessageIds = 'tastyWarning' | 'replaceWithShape';

function findClosestShape(word: string): string | undefined {
  return [...RADIUS_SHAPES].find((shape) =>
    shape.startsWith(word.toLowerCase().slice(0, 3)),
  );
}

export default createRule<[], MessageIds>({
  name: 'valid-radius-shape',
  meta: {
    type: 'problem',
    hasSuggestions: true,
    docs: {
      description: 'Report a radius of one word that Tasty does not know',
    },
    messages: {
      tastyWarning: '{{warning}}',
      replaceWithShape: "Replace '{{shape}}' with '{{suggestion}}'",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    return stringStyleValueListeners(ctx, (value, node, property) => {
      for (const warning of valueWarningsFor(
        'valid-radius-shape',
        property,
        value,
        ctx.config,
      )) {
        const shape = value.trim();
        const suggestion = findClosestShape(shape);
        context.report({
          node,
          messageId: 'tastyWarning',
          data: { warning },
          suggest: suggestion
            ? [
                {
                  messageId: 'replaceWithShape',
                  data: { shape, suggestion },
                  fix: (fixer) => replaceStringValue(fixer, node, suggestion),
                },
              ]
            : [],
        });
      }
    });
  },
});

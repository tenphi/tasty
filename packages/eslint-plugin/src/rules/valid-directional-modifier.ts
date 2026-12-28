import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import { stringStyleValueListeners } from '../style-values.js';
import { valueWarningsFor } from '../tasty-warnings.js';

const RULE = 'valid-directional-modifier';

export default createRule<[], 'tastyWarning'>({
  name: RULE,
  meta: {
    type: 'problem',
    docs: {
      description:
        'Report what Tasty cannot read in a value that names sides or corners',
    },
    messages: { tastyWarning: '{{warning}}' },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    return stringStyleValueListeners(ctx, (value, node, property) => {
      for (const warning of valueWarningsFor(
        RULE,
        property,
        value,
        ctx.config,
      )) {
        context.report({ node, messageId: 'tastyWarning', data: { warning } });
      }
    });
  },
});

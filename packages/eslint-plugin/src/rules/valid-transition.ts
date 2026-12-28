import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import { stringStyleValueListeners } from '../style-values.js';
import {
  SEMANTIC_TRANSITIONS,
  TRANSITION_SEMANTIC_MAPPING,
} from '../constants.js';
import { replaceInStringValue } from '../fix-utils.js';
import { isTransitionName, readTransition } from '../parsers/transition.js';
import type { ScannedToken } from '../parsers/utils.js';
import { CSS_WIDE_KEYWORDS } from '../tasty-source.js';
import { valueWarningsFor } from '../tasty-warnings.js';

type MessageIds =
  | 'tastyWarning'
  | 'unknownTransition'
  | 'preferSemanticTransition'
  | 'useSemantic';

export default createRule<[], MessageIds>({
  name: 'valid-transition',
  meta: {
    type: 'suggestion',
    hasSuggestions: true,
    docs: {
      description:
        'Validate transition property values use valid semantic transition names',
    },
    messages: {
      tastyWarning: '{{warning}}',
      unknownTransition:
        "Unknown transition name '{{name}}'. Use a semantic name ({{known}}) or a CSS property name.",
      preferSemanticTransition:
        "Transition '{{native}}' has a Tasty semantic equivalent — use '{{semantic}}' instead.",
      useSemantic: "Use '{{semantic}}' instead of '{{native}}'",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    function checkName(
      { value: name, offset }: ScannedToken,
      node: TSESTree.Node,
    ): void {
      // `$$name` and `##name` are custom properties.
      if (/^(?:\$\$|##|--)/.test(name)) return;

      const semantic = TRANSITION_SEMANTIC_MAPPING[name];
      if (semantic) {
        context.report({
          node,
          messageId: 'preferSemanticTransition',
          data: { native: name, semantic },
          suggest: [
            {
              messageId: 'useSemantic',
              data: { native: name, semantic },
              fix: (fixer) =>
                replaceInStringValue(
                  fixer,
                  node,
                  [
                    {
                      start: offset,
                      end: offset + name.length,
                      replacement: semantic,
                    },
                  ],
                  context.sourceCode,
                ),
            },
          ],
        });
        return;
      }

      if (!isTransitionName(name)) {
        context.report({
          node,
          messageId: 'unknownTransition',
          data: { name, known: [...SEMANTIC_TRANSITIONS].join(', ') },
        });
      }
    }

    return stringStyleValueListeners(
      ctx,
      (value, node, property) => {
        if (property !== 'transition') return;
        if (CSS_WIDE_KEYWORDS.has(value.trim().toLowerCase())) return;

        const warnings = valueWarningsFor(
          'valid-transition',
          property,
          value,
          ctx.config,
        );
        for (const warning of warnings) {
          context.report({
            node,
            messageId: 'tastyWarning',
            data: { warning },
          });
        }
        // What Tasty reports can be the name itself, such as `#fff`.
        if (warnings.length > 0) return;

        for (const { name } of readTransition(value)) {
          if (name) checkName(name, node);
        }
      },
      { requireTastyJSX: true },
    );
  },
});

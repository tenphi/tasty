import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import { stringStyleValueListeners } from '../style-values.js';
import {
  SEMANTIC_TRANSITIONS,
  KNOWN_CSS_PROPERTIES,
  TRANSITION_SEMANTIC_MAPPING,
} from '../constants.js';
import { replaceInStringValue } from '../fix-utils.js';
import { readTransition } from '../parsers/transition.js';
import type { ScannedToken } from '../parsers/utils.js';
import { CSS_WIDE_KEYWORDS } from '../tasty-source.js';
import { valueWarningsFor } from '../tasty-warnings.js';

type MessageIds =
  | 'tastyWarning'
  | 'unknownTransition'
  | 'preferSemanticTransition'
  | 'useSemantic';

/**
 * `KNOWN_CSS_PROPERTIES` is keyed by camelCase style keys, but a `transition`
 * value can also have the CSS name (`text-decoration-color`): normalize it
 * before the lookup.
 */
function kebabToCamel(name: string): string {
  return name.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase());
}

/**
 * Tasty style names that `KNOWN_CSS_PROPERTIES` also lists, but that name no
 * property a browser implements. The `flow` style sets `flex-direction` /
 * `grid-auto-flow`, yet Tasty has no `flow` transition: it emits the name
 * verbatim (`transition: flow …`), which animates nothing.
 */
const NON_TRANSITION_STYLE_NAMES = new Set(['flow']);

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

      // Tasty and CSS read a name in any case, except for `--name`.
      const lower = name.toLowerCase();
      if (
        NON_TRANSITION_STYLE_NAMES.has(lower) ||
        (!SEMANTIC_TRANSITIONS.has(lower) &&
          !KNOWN_CSS_PROPERTIES.has(name) &&
          !KNOWN_CSS_PROPERTIES.has(kebabToCamel(lower)) &&
          lower !== 'all' &&
          lower !== 'none')
      ) {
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

        for (const warning of valueWarningsFor(
          'valid-transition',
          property,
          value,
          ctx.config,
        )) {
          context.report({
            node,
            messageId: 'tastyWarning',
            data: { warning },
          });
        }
        for (const { name } of readTransition(value)) {
          if (name) checkName(name, node);
        }
      },
      { requireTastyJSX: true },
    );
  },
});

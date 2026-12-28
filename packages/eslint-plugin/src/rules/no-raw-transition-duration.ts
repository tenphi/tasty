import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import { stringStyleValueListeners } from '../style-values.js';
import { replaceInStringValue } from '../fix-utils.js';
import { CSS_WIDE_KEYWORDS, toSnakeCase } from '../tasty-source.js';
import { readTransition, type TransitionEntry } from '../parsers/transition.js';
import {
  getDurationTokens,
  hasRawTimeInExpression,
  isNonzeroTime,
  isTimeLiteral,
} from './motion-duration-utils.js';

type MessageIds =
  | 'rawTransitionDuration'
  | 'rawTransitionDurationExpression'
  | 'useDurationToken'
  | 'useDefaultDuration';

/** The default timing tasty substitutes for a group whose duration is omitted. */
function defaultTimingHint(name: string): string {
  // The parser turns $$name into --name and ##name into --name-color before
  // the transition handler selects its per-property timing variable.
  const property = name.startsWith('$$')
    ? name.slice(2)
    : name.startsWith('##')
      ? `${name.slice(2)}-color`
      : name.startsWith('--')
        ? name.slice(2)
        : // `maxHeight` is `max-height`, and so is the name of its token.
          /[a-z][A-Z]/.test(name)
          ? toSnakeCase(name)
          : name.toLowerCase();
  return `$${property}-transition (falling back to $transition)`;
}

export default createRule<[], MessageIds>({
  name: 'no-raw-transition-duration',
  meta: {
    type: 'suggestion',
    hasSuggestions: true,
    docs: {
      description:
        "Suggest a duration token, or tasty's default timing, instead of a hardcoded transition duration",
    },
    messages: {
      rawTransitionDuration:
        "Transition duration '{{duration}}' is hardcoded. Use a duration token{{available}}{{orOmit}}. For intentional custom timing, explicitly disable tasty/no-raw-transition-duration on this line with a reason.",
      rawTransitionDurationExpression:
        "Transition duration '{{duration}}' contains a hardcoded time. Derive it from a duration token instead. For intentional custom timing, explicitly disable tasty/no-raw-transition-duration on this line with a reason.",
      useDurationToken: "Replace '{{duration}}' with '{{token}}'",
      useDefaultDuration:
        "Remove '{{duration}}' to inherit the default transition timing",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    /** `$`-prefixed config tokens whose name reads as a duration. */
    const durationTokens = getDurationTokens(ctx.config.tokens);

    function checkEntry(
      { words, name, duration, hasDelay }: TransitionEntry,
      node: TSESTree.Node,
    ): void {
      if (!name || !duration) return;
      const keyword = name.value.toLowerCase();
      if (keyword === 'none' || CSS_WIDE_KEYWORDS.has(keyword)) return;

      if (!isTimeLiteral(duration.value)) {
        if (!hasRawTimeInExpression(duration.value)) return;
        // Replacing or dropping a whole expression can change its behavior in
        // ways the rule cannot infer, so offer a report without a quick fix.
        context.report({
          node,
          messageId: 'rawTransitionDurationExpression',
          data: { duration: duration.value },
        });
        return;
      }
      if (!isNonzeroTime(duration.value)) return;

      const start = duration.offset;
      const end = start + duration.value.length;
      // Remove the space next to the duration too, so that it leaves no
      // `fill  ease-in` behind.
      const index = words.indexOf(duration);
      const previous = words[index - 1];
      const removed = previous
        ? { start: previous.offset + previous.value.length, end }
        : { start, end: words[index + 1].offset };

      context.report({
        node,
        messageId: 'rawTransitionDuration',
        data: {
          duration: duration.value,
          available: durationTokens.length
            ? ` (${durationTokens.join(', ')})`
            : '',
          // Without the duration, the delay would be one.
          orOmit: hasDelay
            ? ''
            : `, or omit it to inherit ${defaultTimingHint(name.value)}`,
        },
        suggest: [
          // Config tokens first: naming the project's own duration is better
          // advice than deleting the author's intent, when one exists.
          ...durationTokens.map((token) => ({
            messageId: 'useDurationToken' as const,
            data: { duration: duration.value, token },
            fix: (fixer: Parameters<typeof replaceInStringValue>[0]) =>
              replaceInStringValue(
                fixer,
                node,
                [{ start, end, replacement: token }],
                context.sourceCode,
              ),
          })),
          ...(hasDelay
            ? []
            : [
                {
                  messageId: 'useDefaultDuration' as const,
                  data: { duration: duration.value },
                  fix: (fixer: Parameters<typeof replaceInStringValue>[0]) =>
                    replaceInStringValue(
                      fixer,
                      node,
                      [{ ...removed, replacement: '' }],
                      context.sourceCode,
                    ),
                },
              ]),
        ],
      });
    }

    return stringStyleValueListeners(
      ctx,
      (value, node, property) => {
        if (property !== 'transition') return;
        for (const entry of readTransition(value)) checkEntry(entry, node);
      },
      { requireTastyJSX: true },
    );
  },
});

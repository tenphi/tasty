import type { TSESLint, TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import { stringStyleValueListeners } from '../style-values.js';
import { PRESET_MODIFIERS } from '../constants.js';
import { replaceStringValue } from '../fix-utils.js';
import { CSS_WIDE_KEYWORDS } from '../tasty-source.js';
import { valueWarningsFor } from '../tasty-warnings.js';

type MessageIds = 'tastyWarning' | 'unknownPreset' | 'joinedSlash' | 'useSlash';

const isModifier = (word: string) => PRESET_MODIFIERS.has(word.toLowerCase());

/** Whether a value is of a JSX prop, not of a style object. */
function isPropValue(node: TSESTree.Node): boolean {
  let parent = node.parent;
  while (parent && !/^(?:Property|JSXAttribute)$/.test(parent.type)) {
    parent = parent.parent;
  }
  return parent?.type === 'JSXAttribute';
}

export default createRule<[], MessageIds>({
  name: 'valid-preset',
  meta: {
    type: 'problem',
    hasSuggestions: true,
    docs: {
      description: 'Validate preset property values against config',
    },
    messages: {
      tastyWarning: '{{warning}}',
      unknownPreset:
        "Unknown preset '{{name}}'. Add it to 'presets' in your tasty config, or use a configured preset.",
      joinedSlash:
        "Tasty reads '{{value}}' as one name. Write spaces around the slash: '{{fixed}}'.",
      useSlash: "Write '{{fixed}}'",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);
    const { presets } = ctx.config;

    function checkName(name: string, node: TSESTree.Node): void {
      if (
        presets.length > 0 &&
        !presets.includes(name) &&
        !isModifier(name) &&
        !CSS_WIDE_KEYWORDS.has(name.toLowerCase())
      ) {
        context.report({ node, messageId: 'unknownPreset', data: { name } });
      }
    }

    return stringStyleValueListeners(ctx, (text, node, property) => {
      if (property !== 'preset') return;
      const value = text.trim();
      const [name, ...modifiers] = value.split(/[\s/]+/).filter(Boolean);
      if (!name) return;

      // A component can have a `preset` prop of its own, with any words.
      const isOwnProp =
        isPropValue(node) &&
        !presets.includes(name) &&
        !modifiers.some(isModifier);
      const [warning] = isOwnProp
        ? []
        : valueWarningsFor('valid-preset', property, text, ctx.config);

      // What Tasty reports can be the name itself, such as `$name`.
      if (!warning) checkName(name, node);
      if (isOwnProp) return;

      const fixed = `${name} / ${modifiers.join(' ')}`;
      const canFix =
        modifiers.length > 0 &&
        modifiers.every(isModifier) &&
        // A slash doesn't help a list, or a `$token` as the name.
        !/[,$]/.test(value);
      // The change is a suggestion, because it makes the text look different.
      const suggest: TSESLint.ReportSuggestionArray<MessageIds> = canFix
        ? [
            {
              messageId: 'useSlash',
              data: { fixed },
              fix: (fixer) => replaceStringValue(fixer, node, fixed),
            },
          ]
        : [];

      if (warning) {
        context.report({
          node,
          messageId: 'tastyWarning',
          data: { warning },
          suggest,
        });
      } else if (canFix && /^[^\s/]+\//.test(value)) {
        context.report({
          node,
          messageId: 'joinedSlash',
          data: { value, fixed },
          suggest,
        });
      }
    });
  },
});

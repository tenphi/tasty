import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import { stringStyleValueListeners } from '../style-values.js';
import { PRESET_MODIFIERS } from '../constants.js';
import { replaceStringValue } from '../fix-utils.js';

type MessageIds =
  'unknownPreset' | 'unknownModifier' | 'unreadWords' | 'useSlash';

/** All that Tasty reads: a name, and the modifiers after one spaced slash. */
const RE_PRESET = /^[^\s/]+(?:\s+\/(?:\s+[^/]+)?)?$/;

const isModifier = (word: string) => PRESET_MODIFIERS.has(word.toLowerCase());

export default createRule<[], MessageIds>({
  name: 'valid-preset',
  meta: {
    type: 'problem',
    hasSuggestions: true,
    docs: {
      description: 'Validate preset property values against config',
    },
    messages: {
      unknownPreset:
        "Unknown preset '{{name}}'. Add it to 'presets' in your tasty config, or use a configured preset.",
      unknownModifier:
        "Unknown preset modifier '{{modifier}}'. Valid modifiers: {{valid}}.",
      unreadWords:
        "Tasty does not read all of the preset '{{value}}'. Write one name, and the modifiers after a slash with spaces around it, such as 'h1 / strong'.",
      useSlash: "Write '{{fixed}}'",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    const CSS_GLOBAL_KEYWORDS = new Set([
      'inherit',
      'initial',
      'unset',
      'revert',
      'revert-layer',
    ]);

    function checkPresetValue(value: string, node: TSESTree.Node): void {
      const segments = value.trim().split(/\s*\/\s*/);
      if (segments.length === 0) return;

      const nameSegment = segments[0].trim();
      const modSegment = segments[1]?.trim();

      if (!nameSegment) return;

      const nameTokens = nameSegment.split(/\s+/).filter(Boolean);
      // Mod-only shorthand: every token in the name segment is a recognized
      // modifier (e.g. preset="bold", preset="bold italic").
      const isModOnlyShorthand =
        nameTokens.length > 0 && nameTokens.every(isModifier);

      if (!isModOnlyShorthand) {
        const presetName = nameTokens[0];
        if (
          presetName &&
          ctx.config.presets.length > 0 &&
          !ctx.config.presets.includes(presetName) &&
          !CSS_GLOBAL_KEYWORDS.has(presetName.toLowerCase())
        ) {
          context.report({
            node,
            messageId: 'unknownPreset',
            data: { name: presetName },
          });
        }
        checkShape(value.trim(), node);
      }

      if (modSegment) {
        for (const mod of modSegment.split(/\s+/).filter(Boolean)) {
          if (!isModifier(mod)) {
            context.report({
              node,
              messageId: 'unknownModifier',
              data: {
                modifier: mod,
                valid: [...PRESET_MODIFIERS].join(', '),
              },
            });
          }
        }
      }
    }

    /** The change is a suggestion, because it makes the text look different. */
    function checkShape(value: string, node: TSESTree.Node): void {
      if (RE_PRESET.test(value)) return;
      const [name, ...modifiers] = value.split(/[\s/]+/).filter(Boolean);

      // A component can have a `preset` prop of its own, with any words.
      if (!modifiers.some(isModifier) && !ctx.config.presets.includes(name))
        return;

      const fixed = `${name} / ${modifiers.join(' ')}`;
      const canFix = /^[\w-]+$/.test(name) && modifiers.every(isModifier);
      context.report({
        node,
        messageId: 'unreadWords',
        data: { value },
        suggest: canFix
          ? [
              {
                messageId: 'useSlash',
                data: { fixed },
                fix: (fixer) => replaceStringValue(fixer, node, fixed),
              },
            ]
          : [],
      });
    }

    return stringStyleValueListeners(ctx, (value, node, property) => {
      if (property === 'preset') checkPresetValue(value, node);
    });
  },
});

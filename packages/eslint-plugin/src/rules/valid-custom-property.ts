import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import { stringStyleValueListeners } from '../style-values.js';
import { BUILT_IN_CUSTOM_PROPERTIES } from '../constants.js';
import { isTransitionName } from '../parsers/transition.js';
import { objectEntries } from '../utils.js';
import { scanValueWords } from '../value-words.js';

type MessageIds = 'invalidSyntax' | 'unknownProperty';

interface PendingExistenceCheck {
  token: string;
  baseName: string;
  node: TSESTree.Node;
}

export default createRule<[], MessageIds>({
  name: 'valid-custom-property',
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Validate $name custom property references',
    },
    messages: {
      invalidSyntax:
        "Invalid custom property '{{token}}'. Use '$name' with letters, digits, or hyphens (e.g. $accent-color).",
      unknownProperty:
        "Unknown custom property '{{token}}'. Declare it as a '$name' key in a styles object or 'tokens' prop in this file, or add it to your tasty config.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);
    const fileCustomProperties = new Set<string>();
    const pendingChecks: PendingExistenceCheck[] = [];

    function checkValue(value: string, node: TSESTree.Node): void {
      if (ctx.config.tokens === false) return;

      for (const word of scanValueWords(value)) {
        // A dynamic color opacity is another custom-property reference.
        const token =
          word.value.startsWith('#') && word.value.includes('.$')
            ? word.value.slice(word.value.indexOf('.$') + 1)
            : word.value;
        if (!token.startsWith('$')) continue;
        if (
          token.startsWith('$$') &&
          word.isFunction &&
          value[word.offset + word.value.length] === '('
        )
          continue;
        const baseName = token.startsWith('$$') ? '$' + token.slice(2) : token;

        pendingChecks.push({ token, baseName, node });
      }
    }

    function isKnown(name: string): boolean {
      // A transition without a duration reads it from `$<its name>-transition`.
      const transition = /^\$(.+)-transition$/.exec(name)?.[1];
      return (
        BUILT_IN_CUSTOM_PROPERTIES.has(name) ||
        fileCustomProperties.has(name) ||
        (ctx.config.tokens || []).includes(name) ||
        (!!transition &&
          (isTransitionName(transition) || isKnown('$' + transition)))
      );
    }

    const listeners = stringStyleValueListeners(ctx, checkValue, {
      onDeclaration(name) {
        if (/^\$[^$]/.test(name)) fileCustomProperties.add(name);
      },
      onProgramExit() {
        if (
          !Array.isArray(ctx.config.tokens) ||
          ctx.config.tokens.length === 0
        ) {
          return;
        }

        for (const { token, baseName, node } of pendingChecks) {
          if (isKnown(baseName)) continue;

          context.report({
            node,
            messageId: 'unknownProperty',
            data: { token },
          });
        }
      },
    });

    return {
      ...listeners,
      // `'--progress'` in an inline `style` sets the property of `$progress`.
      JSXAttribute(node: TSESTree.JSXAttribute) {
        listeners.JSXAttribute(node);
        if (
          node.name.name !== 'style' ||
          node.value?.type !== 'JSXExpressionContainer'
        )
          return;
        for (const { name } of objectEntries(node.value.expression)) {
          if (name.startsWith('--'))
            fileCustomProperties.add('$' + name.slice(2));
        }
      },
    };
  },
});

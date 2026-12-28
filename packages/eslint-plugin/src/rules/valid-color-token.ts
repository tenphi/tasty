import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import { stringStyleValueListeners } from '../style-values.js';
import { BUILT_IN_COLOR_TOKENS } from '../constants.js';
import { RE_COLOR_LAYER } from '../tasty-source.js';
import { valueWarningsFor } from '../tasty-warnings.js';
import { isRawHexColor } from '../utils.js';
import { scanValueWords } from '../value-words.js';

type MessageIds = 'tastyWarning' | 'unknownToken';

interface PendingExistenceCheck {
  token: string;
  baseName: string;
  node: TSESTree.Node;
}

export default createRule<[], MessageIds>({
  name: 'valid-color-token',
  meta: {
    type: 'problem',
    docs: {
      description: 'Validate color token syntax and existence',
    },
    messages: {
      tastyWarning: '{{warning}}',
      unknownToken:
        "Unknown color token '{{token}}'. Declare it as a '#name' key, or add it to 'tokens' in your tasty config.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);
    const fileColorTokens = new Set<string>();
    const pendingChecks: PendingExistenceCheck[] = [];

    function checkColorTokensInValue(
      value: string,
      node: TSESTree.Node,
      property: string,
    ): void {
      for (const warning of valueWarningsFor(
        'valid-color-token',
        property,
        value,
        ctx.config,
      )) {
        context.report({ node, messageId: 'tastyWarning', data: { warning } });
      }
      if (ctx.config.tokens === false) return;

      for (const word of scanValueWords(value)) {
        const token = word.value;
        if (!token.startsWith('#')) continue;
        if (
          token.startsWith('##') &&
          word.isFunction &&
          value[word.offset + token.length] === '('
        )
          continue;

        if (isRawHexColor(token)) continue;

        if (!RE_COLOR_LAYER.test(token.replace(/^##/, '#'))) continue;

        const baseName = token.startsWith('##')
          ? '#' + token.slice(2).split('.')[0]
          : '#' + token.slice(1).split('.')[0];

        if (BUILT_IN_COLOR_TOKENS.has(baseName)) continue;

        pendingChecks.push({ token, baseName, node });
      }
    }

    return stringStyleValueListeners(ctx, checkColorTokensInValue, {
      onDeclaration(name) {
        if (/^#[^#]/.test(name)) fileColorTokens.add(name);
      },
      onProgramExit() {
        if (
          !Array.isArray(ctx.config.tokens) ||
          ctx.config.tokens.length === 0
        ) {
          return;
        }

        for (const { token, baseName, node } of pendingChecks) {
          if (fileColorTokens.has(baseName)) continue;
          if (ctx.config.tokens.includes(baseName)) continue;

          context.report({
            node,
            messageId: 'unknownToken',
            data: { token },
          });
        }
      },
    });
  },
});

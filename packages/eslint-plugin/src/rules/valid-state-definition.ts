import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import {
  TastyContext,
  stateDefinitions,
  styleObjectListeners,
} from '../context.js';
import { getStringValue, objectEntries } from '../utils.js';
import { parseStateDefinition } from '../parsers/state-key-parser.js';
import { aliasNameWarnings } from '../tasty-warnings.js';

type MessageIds = 'invalidName' | 'invalidDefinition';

export default createRule<[], MessageIds>({
  name: 'valid-state-definition',
  meta: {
    type: 'problem',
    docs: {
      description: 'Validate the names and values of state aliases',
    },
    messages: {
      invalidName: '{{warning}}',
      invalidDefinition: '{{reason}}',
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    function checkName(name: string, node: TSESTree.Node): boolean {
      const [warning] = aliasNameWarnings(name);
      if (!warning) return true;
      context.report({ node, messageId: 'invalidName', data: { warning } });
      return false;
    }

    function checkDefinition(
      name: string,
      value: string,
      node: TSESTree.Node,
    ): void {
      for (const { message: reason } of parseStateDefinition(name, value)
        .errors) {
        context.report({
          node,
          messageId: 'invalidDefinition',
          data: { reason },
        });
      }
    }

    function handleStyleObject(node: TSESTree.ObjectExpression) {
      if (!ctx.isStyleObject(node)) return;
      for (const { name, key, value, valueNode } of stateDefinitions(node))
        if (checkName(name, key)) checkDefinition(name, value, valueNode);
    }

    return {
      ImportDeclaration(node) {
        ctx.trackImport(node);
      },

      ...styleObjectListeners(handleStyleObject),

      CallExpression(node) {
        if (ctx.isTastyCall(node)?.importedName !== 'configure') return;
        for (const option of objectEntries(node.arguments[0])) {
          if (option.name !== 'states') continue;
          for (const { name, key, value } of objectEntries(option.value)) {
            const definition = getStringValue(value);
            if (checkName(name, key) && definition !== null)
              checkDefinition(name, definition, value);
          }
        }
      },
    };
  },
});

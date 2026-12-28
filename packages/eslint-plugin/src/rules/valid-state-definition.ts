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

    function checkDefinitions(
      definitions: ReturnType<typeof stateDefinitions>,
    ): void {
      const values = Object.fromEntries(
        definitions.flatMap(({ name, value }) =>
          value === null ? [] : [[name, value]],
        ),
      );
      for (const { name, key, value, valueNode } of definitions) {
        if (!checkName(name, key) || value === null) continue;
        const { errors } = parseStateDefinition(name, value, values);
        for (const { message: reason } of errors) {
          context.report({
            node: valueNode,
            messageId: 'invalidDefinition',
            data: { reason },
          });
        }
      }
    }

    function handleStyleObject(node: TSESTree.ObjectExpression) {
      if (ctx.isStyleObject(node)) checkDefinitions(stateDefinitions(node));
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
          checkDefinitions(
            objectEntries(option.value).map(({ name, key, value }) => ({
              name,
              key,
              value: getStringValue(value),
              valueNode: value,
            })),
          );
        }
      },
    };
  },
});

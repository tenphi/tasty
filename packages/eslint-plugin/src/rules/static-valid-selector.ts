import type { TSESTree } from '@typescript-eslint/utils';
import selectorParser from 'postcss-selector-parser';
import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import { stripComments } from '../tasty-source.js';
import { getStringValue } from '../utils.js';

type MessageIds = 'invalidSelector' | 'selectorNotString';

/** An element, a class, an id or a pseudo-class, with a letter for each escape. */
const RE_NAME =
  /^(?:[.#]|::?|.*\|)?(?:--|-?[a-z_\x80-\uffff])[\w\x80-\uffff-]*$/i;
/** `\:`, or a character code with the space that ends it: `\31 `. */
const RE_ESCAPE = /\\(?:[\da-f]{1,6}\s?|[^\n])/gi;
/** `[data-level=1]`. */
const RE_BARE_NUMBER = /^\[[^"'\\]*=\s*-?\d/;

/** Why browsers drop a rule with this selector, or null. */
function findProblem(source: string): string | null {
  const selector = stripComments(source);
  if (!selector.trim()) return 'Selector cannot be empty';

  let root: selectorParser.Root;
  try {
    root = selectorParser().astSync(selector);
  } catch (error) {
    return (error as Error).message;
  }

  for (const { nodes } of root.nodes) {
    if (!nodes.join('').trim()) return 'A selector next to a comma is empty';

    // The parser takes any text for a name or a combinator.
    for (const [index, node] of nodes.entries()) {
      // The arguments of a pseudo-class are left out, because `2n` in
      // `:nth-child(2n)` is not a name.
      const text = node.type === 'pseudo' ? node.value : String(node).trim();
      const next = nodes[index + 1];

      if (node.type === 'combinator') {
        if (!/^[>+~]?$/.test(text)) return `Unexpected ${text}`;
        if (text && (index === 0 || !next || next.type === 'combinator'))
          return `Nothing on one side of '${text}'`;
      } else if (node.type === 'string') {
        return `Unexpected ${text}`;
      } else if (node.type === 'attribute') {
        if (RE_BARE_NUMBER.test(text))
          return `The value in ${text} needs quotes`;
      } else if (
        /^(?:tag|class|id|pseudo)$/.test(node.type) &&
        !RE_NAME.test(text.replace(RE_ESCAPE, 'a'))
      ) {
        return `'${text}' is not a valid name`;
      }
    }
  }
  return null;
}

export default createRule<[], MessageIds>({
  name: 'static-valid-selector',
  meta: {
    type: 'problem',
    docs: {
      description:
        'Validate the selector string in tastyStatic(selector, styles) calls',
    },
    messages: {
      invalidSelector: 'Invalid CSS selector: {{reason}}',
      selectorNotString: 'tastyStatic() selector must be a string literal.',
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    return {
      ImportDeclaration(node) {
        ctx.trackImport(node);
      },

      CallExpression(node: TSESTree.CallExpression) {
        const imp = ctx.isTastyCall(node);
        if (!imp || imp.importedName !== 'tastyStatic') return;

        // Only check selector mode: tastyStatic(selector, styles)
        if (node.arguments.length !== 2) return;

        const firstArg = node.arguments[0];

        // Must be a string literal
        const selectorValue = getStringValue(firstArg);
        if (selectorValue === null) {
          // Could be a StaticStyle object (extending), which is fine
          if (
            firstArg.type === 'Identifier' ||
            firstArg.type === 'MemberExpression'
          ) {
            return;
          }

          context.report({
            node: firstArg,
            messageId: 'selectorNotString',
          });
          return;
        }

        const reason = findProblem(selectorValue);
        if (reason) {
          context.report({
            node: firstArg,
            messageId: 'invalidSelector',
            data: { reason },
          });
        }
      },
    };
  },
});

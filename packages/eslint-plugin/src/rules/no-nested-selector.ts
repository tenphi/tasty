import type { TSESTree } from '@typescript-eslint/utils';
import type { RuleFix, RuleFixer } from '@typescript-eslint/utils/ts-eslint';
import { createRule } from '../create-rule.js';
import { TastyContext, styleObjectListeners } from '../context.js';
import { isSelectorKey } from '../parsers/state-key-parser.js';
import {
  pseudoElementIndex,
  pseudoElementName,
  splitSelectorsSafely,
} from '../tasty-source.js';
import { selectorKeyWarnings } from '../tasty-warnings.js';
import { getKeyName, isUndefined, unwrapExpression } from '../utils.js';

type MessageIds = 'noNestedSelector';

/** A value that removes the styles of the same key below it. */
function isRemoval(value: TSESTree.Node): boolean {
  return (
    isUndefined(value) ||
    (value.type === 'Literal' &&
      (value.value === null || value.value === false))
  );
}

/** The sub-element of a style key: for a pseudo-element, the one to write. */
function subElementName(key: string): string {
  return key[0] === '&'
    ? pseudoElementName(key.slice(pseudoElementIndex(key)))
    : key;
}

/** The keys of an object without `except`, or null where one is not visible. */
function visibleKeys(
  object: TSESTree.ObjectExpression,
  except?: TSESTree.Property,
): string[] | null {
  const keys: string[] = [];
  for (const prop of object.properties) {
    if (prop === except) continue;
    if (prop.type !== 'Property' || prop.computed) return null;
    keys.push(getKeyName(prop.key) ?? '');
  }
  return keys;
}

export default createRule<[], MessageIds>({
  name: 'no-nested-selector',
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow selectors as style keys in favor of sub-elements',
    },
    messages: {
      noNestedSelector: '{{warning}}',
    },
    fixable: 'code',
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    /**
     * Writes a pseudo-element as a sub-element, `Before: { $: '&::before', … }`.
     * Returns null where the name can be taken or the styles are not visible.
     */
    function toSubElement(
      fixer: RuleFixer,
      styles: TSESTree.ObjectExpression,
      prop: TSESTree.Property,
      key: string,
    ): RuleFix[] | null {
      const value = unwrapExpression(prop.value);
      if (value.type !== 'ObjectExpression') return null;
      if (key[0] !== '&' || splitSelectorsSafely(key).length > 1) return null;

      const name = subElementName(key);
      if (!/^[A-Z][a-zA-Z0-9]*$/.test(name)) return null;
      const others = visibleKeys(styles, prop);
      if (!others || others.map(subElementName).includes(name)) return null;
      const own = visibleKeys(value);
      if (!own || own.includes('$')) return null;

      const [first] = value.properties;
      const affix = `$: ${context.sourceCode.getText(prop.key)}`;
      if (!first) {
        return [
          fixer.replaceText(prop.key, name),
          fixer.replaceText(value, `{ ${affix} }`),
        ];
      }
      const isOnNewLine = first.loc.start.line > value.loc.start.line;
      return [
        fixer.replaceText(prop.key, name),
        fixer.insertTextBefore(
          first,
          `${affix},${isOnNewLine ? `\n${' '.repeat(first.loc.start.column)}` : ' '}`,
        ),
      ];
    }

    function handleStyleObject(node: TSESTree.ObjectExpression) {
      if (!ctx.isStyleObject(node)) return;

      for (const prop of node.properties) {
        if (prop.type !== 'Property' || prop.computed) continue;

        const key = getKeyName(prop.key);
        if (key === null || !isSelectorKey(key)) continue;
        if (isRemoval(unwrapExpression(prop.value))) continue;

        const isInSubElement = ctx.getRootStyleObject(node) !== node;
        for (const warning of selectorKeyWarnings(key, isInSubElement)) {
          context.report({
            node: prop.key,
            messageId: 'noNestedSelector',
            data: { warning },
            fix: (fixer) => toSubElement(fixer, node, prop, key),
          });
        }
      }
    }

    return {
      ImportDeclaration(node) {
        ctx.trackImport(node);
      },

      ...styleObjectListeners(handleStyleObject),
    };
  },
});

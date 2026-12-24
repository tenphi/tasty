import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext, styleObjectListeners } from '../context.js';
import { SPECIAL_STYLE_KEYS } from '../constants.js';
import {
  getKeyName,
  getStringValue,
  objectEntries,
  unwrapExpression,
} from '../utils.js';
import {
  isStateNotation,
  isUnconditionalState,
  parseStateKey,
} from '../parsers/state-key-parser.js';
import { RE_NAME } from '../tasty-source.js';

type MessageIds =
  | 'stateKeyAtTopLevel'
  | 'selectorAtTopLevel'
  | 'invalidKeyframesStructure'
  | 'invalidPropertiesStructure'
  | 'invalidFontFaceStructure'
  | 'invalidCounterStyleStructure'
  | 'invalidFunctionStructure'
  | 'stringKeyframesStep'
  | 'invalidPropertyName'
  | 'unknownSpecialKey'
  | 'recipeNotString';

const KNOWN_SPECIAL_KEYS = [...SPECIAL_STYLE_KEYS]
  .map((key) => `'${key}'`)
  .join(', ');

/** The message for a value of each special key that is not an object. */
const STRUCTURE_MESSAGES: Record<string, MessageIds> = {
  '@keyframes': 'invalidKeyframesStructure',
  '@property': 'invalidPropertiesStructure',
  '@font-face': 'invalidFontFaceStructure',
  '@counter-style': 'invalidCounterStyleStructure',
  '@function': 'invalidFunctionStructure',
};

/**
 * Whether an at-rule value is *definitely* not the descriptor object it must be.
 *
 * Only literal shapes are conclusive. An identifier, member expression, or call
 * can perfectly well evaluate to an object — `'@font-face': fontFaceMap` is valid
 * — so anything the plugin cannot see into is left alone.
 */
function isDefinitelyNotAnObject(value: TSESTree.Node): boolean {
  return (
    value.type === 'Literal' ||
    value.type === 'TemplateLiteral' ||
    value.type === 'ArrayExpression'
  );
}

export default createRule<[], MessageIds>({
  name: 'valid-styles-structure',
  meta: {
    type: 'problem',
    docs: {
      description:
        'Validate overall structure of styles object passed to tasty APIs',
    },
    messages: {
      stateKeyAtTopLevel:
        "The state '{{key}}' cannot be at the top level of the styles. It goes into the value of each style, such as fill: { {{example}} }.",
      selectorAtTopLevel:
        "Tasty ignores '{{key}}' at the top level of the styles. A state goes into the value of each style, such as fill: { _: '#white', ':hover': '#gray' }. To style another element or a pseudo-element, write a sub-element, such as Before: { $: '&::before', content: '\"\"' }.",
      invalidKeyframesStructure:
        '@keyframes value must be an object of { name: { step: styles } }.',
      invalidPropertiesStructure:
        "'@property' value must be an object of { '$name': { syntax, inherits, initialValue } }.",
      invalidFontFaceStructure:
        "'@font-face' value must be an object of { familyName: descriptors | descriptors[] }.",
      invalidCounterStyleStructure:
        "'@counter-style' value must be an object of { name: descriptors }.",
      invalidFunctionStructure:
        "'@function' value must be an object of { '$$name': { args, result } }.",
      stringKeyframesStep:
        "Tasty ignores the keyframes step '{{step}}', because it is a CSS string. Write a styles object, such as { opacity: 0.4 }.",
      invalidPropertyName:
        "Tasty ignores the property name '{{name}}'. Write '$name' to register --name, or '#name' to register the color --name-color. A name starts with a letter or an underscore.",
      unknownSpecialKey:
        "Tasty ignores '{{key}}' with an object. The keys that take one are {{known}}. A state goes into the value of each style, such as fill: { _: '#white', '@media(w < 600px)': '#gray' }.",
      recipeNotString: "'recipe' value must be a string.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    function checkSteps(steps: TSESTree.Node): void {
      for (const { name: step, value } of objectEntries(steps)) {
        if (value.type !== 'TemplateLiteral' && getStringValue(value) === null)
          continue;
        context.report({
          node: value,
          messageId: 'stringKeyframesStep',
          data: { step },
        });
      }
    }

    function checkPropertyNames(properties: TSESTree.Node): void {
      for (const { name, key } of objectEntries(properties)) {
        if (/^[$#]/.test(name) && RE_NAME.test(name.slice(1))) continue;
        context.report({
          node: key,
          messageId: 'invalidPropertyName',
          data: { name },
        });
      }
    }

    function handleStyleObject(node: TSESTree.ObjectExpression) {
      if (!ctx.isStyleObject(node)) return;

      for (const prop of node.properties) {
        if (prop.type !== 'Property' || prop.computed) continue;

        const key = getKeyName(prop.key);
        if (key === null) continue;

        // Check for state keys at top level (common mistake)
        if (isStateNotation(key)) {
          const state = isUnconditionalState(key) ? '' : `, '${key}': '#gray'`;
          context.report({
            node: prop.key,
            messageId: parseStateKey(key).errors.length
              ? 'selectorAtTopLevel'
              : 'stateKeyAtTopLevel',
            data: { key, example: `_: '#white'${state}` },
          });
          continue;
        }

        const value = unwrapExpression(prop.value);

        if (SPECIAL_STYLE_KEYS.has(key)) {
          if (isDefinitelyNotAnObject(value)) {
            context.report({
              node: prop.value,
              messageId: STRUCTURE_MESSAGES[key],
            });
          }
          if (key === '@keyframes') {
            for (const { value: steps } of objectEntries(value))
              checkSteps(steps);
          }
          if (key === '@property') checkPropertyNames(value);
          continue;
        }

        // Any other `@` key names a state, and its value is a string.
        if (key.startsWith('@') && value.type === 'ObjectExpression') {
          context.report({
            node: prop.key,
            messageId: 'unknownSpecialKey',
            data: { key, known: KNOWN_SPECIAL_KEYS },
          });
          continue;
        }

        // Validate recipe is a string
        if (key === 'recipe') {
          const str = getStringValue(prop.value);
          if (str === null && prop.value.type !== 'Literal') {
            // Allow string literals, template literals without expressions
            if (
              prop.value.type !== 'TemplateLiteral' ||
              prop.value.expressions.length > 0
            ) {
              context.report({
                node: prop.value,
                messageId: 'recipeNotString',
              });
            }
          }
        }
      }
    }

    return {
      ImportDeclaration(node) {
        ctx.trackImport(node);
      },

      ...styleObjectListeners(handleStyleObject),

      CallExpression(node) {
        ctx.getKeyframesSteps(node).forEach(checkSteps);
        if (ctx.isTastyCall(node)?.importedName !== 'configure') return;
        for (const { name, value } of objectEntries(node.arguments[0])) {
          if (name === 'properties') checkPropertyNames(value);
        }
      },
    };
  },
});

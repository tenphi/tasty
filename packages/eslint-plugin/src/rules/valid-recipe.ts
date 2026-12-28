import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import { stringStyleValueListeners } from '../style-values.js';
import {
  getKeyName,
  getStringValue,
  objectEntries,
  outermostExpression,
} from '../utils.js';

type MessageIds =
  | 'unknownRecipe'
  | 'reservedName'
  | 'recipeInRecipe'
  | 'subElementInRecipe'
  | 'recipeInGlobalStyles';

export default createRule<[], MessageIds>({
  name: 'valid-recipe',
  meta: {
    type: 'problem',
    docs: {
      description:
        'Validate the definitions of recipes and where they are used',
    },
    messages: {
      unknownRecipe:
        "Unknown recipe '{{name}}'. Add it to 'recipes' in your tasty config, or use a configured recipe.",
      reservedName:
        'Recipe name "none" is reserved. It means "no base recipes", as in recipe: \'none / post-recipe\'. Choose a different name.',
      recipeInRecipe:
        'Recipe "{{name}}" contains a "recipe" key. Recipes cannot reference other recipes. Combine the names where you apply them: recipe: \'base elevated\'.',
      subElementInRecipe:
        'Recipe "{{name}}" contains sub-element key "{{key}}". Recipes must be flat styles without sub-element keys.',
      recipeInGlobalStyles:
        'Recipe "{{name}}" is not applied. In configure({ globalStyles }), write its styles instead.',
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    function checkRecipeValue(value: string, node: TSESTree.Node): void {
      if (ctx.config.recipes.length === 0) return;

      // Split by / for pre/post merge separation
      const sections = value.split('/');
      for (const section of sections) {
        const names = section.trim().split(/\s+/);
        for (const name of names) {
          if (name.length === 0 || name === 'none') continue;
          if (!ctx.config.recipes.includes(name)) {
            context.report({
              node,
              messageId: 'unknownRecipe',
              data: { name },
            });
          }
        }
      }
    }

    /** Styles in `configure()`: a recipe is flat, and global styles take none. */
    function checkConfigured(node: TSESTree.ObjectExpression): void {
      const styleCtx = ctx.getStyleContext(node);
      if (styleCtx?.type !== 'configure') return;

      if (styleCtx.isSelectorMode) {
        for (const { name, value } of objectEntries(node)) {
          const recipe = name === 'recipe' ? getStringValue(value) : null;
          if (!recipe || recipe === 'none') continue;
          context.report({
            node: value,
            messageId: 'recipeInGlobalStyles',
            data: { name: recipe },
          });
        }
        return;
      }

      const definition = outermostExpression(node).parent;
      if (definition?.type !== 'Property') return;
      const name = getKeyName(definition.key);
      if (name === null || ctx.getRootStyleObject(node) !== node) return;

      if (name === 'none')
        context.report({ node: definition.key, messageId: 'reservedName' });
      for (const { name: key, key: keyNode } of objectEntries(node)) {
        if (key !== 'recipe' && !ctx.isSubElementKey(key)) continue;
        context.report({
          node: keyNode,
          messageId: key === 'recipe' ? 'recipeInRecipe' : 'subElementInRecipe',
          data: { name, key },
        });
      }
    }

    const listeners = stringStyleValueListeners(
      ctx,
      (value, node, property) => {
        if (property === 'recipe') checkRecipeValue(value, node);
      },
    );
    return {
      ...listeners,
      ObjectExpression(node) {
        listeners.ObjectExpression(node);
        checkConfigured(node);
      },
    };
  },
});

import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './valid-recipe.js';

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 2024, sourceType: 'module' },
});

const configure = (options: string) => `
        import { configure } from '@tastyle/react';
        configure({ ${options} });
      `;

tester.run('valid-recipe', rule, {
  valid: [
    configure(`recipes: { card: { padding: '4x', $gap: '1x' } }`),
    configure(`globalStyles: { body: { preset: 't3', recipe: 'none' } }`),
    // Not a definition: components take recipes, also in a sub-element
    `import { tasty } from '@tastyle/react';
      tasty({ styles: { recipe: 'card', Title: { recipe: 'elevated' } } });`,
  ],
  invalid: [
    {
      code: configure(`recipes: { none: { padding: '4x' } }`),
      errors: [{ messageId: 'reservedName' }],
    },
    {
      code: configure(
        `recipes: { card: { recipe: 'base', Title: { preset: 'h3' } } }`,
      ),
      errors: [
        { messageId: 'recipeInRecipe', data: { name: 'card' } },
        {
          messageId: 'subElementInRecipe',
          data: { name: 'card', key: 'Title' },
        },
      ],
    },
    {
      code: configure(
        `globalStyles: { body: { recipe: 'card', Title: { recipe: 'big' } } }`,
      ),
      errors: [
        { messageId: 'recipeInGlobalStyles', data: { name: 'card' } },
        { messageId: 'recipeInGlobalStyles', data: { name: 'big' } },
      ],
    },
  ],
});

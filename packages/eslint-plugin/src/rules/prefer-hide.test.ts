import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './prefer-hide.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

tester.run('prefer-hide', rule, {
  valid: [
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { hide: true, display: 'flex' } });
      `,
    },
  ],
  invalid: [
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { display: 'none' } });
      `,
      // Not a fix, because `hide` also wins over the `display` of a variant.
      output: null,
      errors: [
        {
          messageId: 'preferHide',
          suggestions: [
            {
              messageId: 'replaceWithHide',
              output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { hide: true } });
      `,
            },
          ],
        },
      ],
    },
    {
      // State-map case: report-only (no safe fix — parent key can't change).
      code: `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: {
            display: { _: 'flex', hovered: 'none' },
          },
        });
      `,
      errors: [{ messageId: 'preferHide' }],
    },
    // A `hide` that is there, or can be, would be another one.
    ...[
      "display: 'none', hide: { hovered: true }",
      "...base, display: 'none'",
    ].map((styles) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${styles} } });
      `,
      output: null,
      errors: [{ messageId: 'preferHide' as const }],
    })),
  ],
});

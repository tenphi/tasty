import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './valid-radius-shape.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

tester.run('valid-radius-shape', rule, {
  valid: [
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { radius: 'round' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { radius: '1r' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { radius: '4px 8px' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { radius: 'none' } });
      `,
    },
    {
      // Non-tasty code is ignored.
      code: `
        const obj = { radius: 'rount' };
      `,
    },
  ],
  invalid: [
    {
      // Typo close to a known shape → suggestion offered.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { radius: 'rount' } });
      `,
      errors: [
        {
          messageId: 'unknownShape',
          data: {
            shape: 'rount',
            valid: 'round, ellipse, leaf, backleaf',
            hint: " Did you mean 'round'?",
          },
          suggestions: [
            {
              messageId: 'replaceWithShape',
              output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { radius: 'round' } });
      `,
            },
          ],
        },
      ],
    },
    {
      // No close match → report-only (no suggestion).
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { radius: 'xyz' } });
      `,
      errors: [{ messageId: 'unknownShape' }],
    },
  ],
});

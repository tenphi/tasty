import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './no-important.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

tester.run('no-important', rule, {
  valid: [
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '#red' } });
      `,
    },
  ],
  invalid: [
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '#red !important' } });
      `,
      // Without it, another style can win, so `--fix` leaves it.
      output: null,
      errors: [
        {
          messageId: 'noImportant',
          suggestions: [
            {
              messageId: 'removeImportant',
              output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '#red' } });
      `,
            },
          ],
        },
      ],
    },
    {
      // A sub-element's styles are a style object in their own right and are
      // visited separately, so they must be reported exactly once — not once
      // as a "state" of `Icon` and again on their own.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { Icon: { fill: '#red !important' } } });
      `,
      output: null,
      errors: [
        {
          messageId: 'noImportant',
          suggestions: [
            {
              messageId: 'removeImportant',
              output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { Icon: { fill: '#red' } } });
      `,
            },
          ],
        },
      ],
    },
    {
      // A genuine state map inside a sub-element is still reported.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { Icon: { fill: { _: '#red !important' } } } });
      `,
      output: null,
      errors: [
        {
          messageId: 'noImportant',
          suggestions: [
            {
              messageId: 'removeImportant',
              output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { Icon: { fill: { _: '#red' } } } });
      `,
            },
          ],
        },
      ],
    },
  ],
});

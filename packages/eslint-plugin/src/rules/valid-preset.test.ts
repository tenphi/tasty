import { resolve } from 'node:path';
import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './valid-preset.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const wrap = (preset: string) => `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: '${preset}' } });
      `;

tester.run('valid-preset', rule, {
  valid: [
    // Without modifiers, the words can be of a component's own `preset` prop.
    `
        import { Report } from './report';
        <><Report preset="last 7 days" /><Report preset="icon small" /></>;
      `,
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: 'h1' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: 'h1 / strong' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: 'h1 / strong italic' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: 'h1 / strong tight' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: 'h1 / italic tight' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: 'h1 / strong italic tight' } });
      `,
    },
    // Tasty reads its keywords in any case.
    ...['h1 / Strong Italic', 'BOLD', 'Inherit'].map((preset) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: '${preset}' } });
      `,
    })),
    // `normal` sets `line-height: normal`.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: 'h1 / normal' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: 'h1 / strong normal' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: 'normal' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: 'bold' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: 'bold italic' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: 'inherit' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: { _: 'h1', ':hover': 'h1 / strong italic' } } });
      `,
    },
  ],
  invalid: [
    // Tasty reads one name, and the modifiers after one spaced slash.
    ...[
      ['h1 strong', 'h1 / strong'],
      ['h1 Strong italic', 'h1 / Strong italic'],
      ['h1 strong / italic', 'h1 / strong italic'],
      ['h1 / strong / italic', 'h1 / strong italic'],
      ['h1/strong', 'h1 / strong'],
      ['inherit strong', 'inherit / strong'],
      ['inherit/strong', 'inherit / strong'],
    ].map(([value, fixed]) => ({
      code: wrap(value),
      errors: [
        {
          messageId: 'unreadWords' as const,
          data: { value },
          suggestions: [
            {
              messageId: 'useSlash' as const,
              data: { fixed },
              output: wrap(fixed),
            },
          ],
        },
      ],
    })),
    // It is not clear what these mean.
    ...['h1 strong heavy', 'h1, strong'].map((value) => ({
      code: wrap(value),
      errors: [
        { messageId: 'unreadWords' as const, data: { value }, suggestions: [] },
      ],
    })),
    {
      // The config lists the preset, so any second word is a mistake.
      filename: resolve('test/fixtures/style-values/component.ts'),
      code: wrap('body heavy'),
      errors: [{ messageId: 'unreadWords', data: { value: 'body heavy' } }],
    },
    {
      // A keyword needs no place in `presets`.
      filename: resolve('test/fixtures/style-values/component.ts'),
      code: wrap('inherit / heavy'),
      errors: [{ messageId: 'unknownModifier' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: 'h1 / wat' } });
      `,
      errors: [{ messageId: 'unknownModifier' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: 'h1 / strong wat' } });
      `,
      errors: [{ messageId: 'unknownModifier' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: 'h1 / wat oops' } });
      `,
      errors: [
        { messageId: 'unknownModifier' },
        { messageId: 'unknownModifier' },
      ],
    },
  ],
});

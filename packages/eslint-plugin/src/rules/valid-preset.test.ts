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

/** What Tasty says about a value that it doesn't read in full. */
const shapeWarning = (value: string) =>
  `preset="${value}": this style takes one name, then a slash and its modifiers, such as "h1 / strong italic". The rest is ignored. The modifiers are strong, bold, italic, icon, tight, normal.`;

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
      ['inherit strong', 'inherit / strong'],
    ].map(([value, fixed]) => ({
      code: wrap(value),
      errors: [
        {
          messageId: 'tastyWarning' as const,
          data: { warning: shapeWarning(value) },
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
    // With no spaces around the slash, it is a part of the name.
    ...[
      ['h1/strong', 'h1 / strong'],
      ['inherit/strong', 'inherit / strong'],
    ].map(([value, fixed]) => ({
      code: wrap(value),
      errors: [
        {
          messageId: 'tastyWarning' as const,
          data: {
            warning: `preset="${value}": write spaces around the slash, such as "h1 / strong".`,
          },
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
    ...[
      'h1 strong heavy',
      'h1, strong',
      'h1 heavy',
      'h1 / wat',
      'h1 / strong wat',
      'inherit / heavy',
    ].map((value) => ({
      code: wrap(value),
      errors: [
        {
          messageId: 'tastyWarning' as const,
          data: { warning: shapeWarning(value) },
          suggestions: [],
        },
      ],
    })),
    {
      // The config lists the preset, so the prop is Tasty's.
      filename: resolve('test/fixtures/style-values/component.tsx'),
      code: `<Report preset="body heavy" />;`,
      errors: [
        {
          messageId: 'tastyWarning',
          data: { warning: shapeWarning('body heavy') },
        },
      ],
    },
    // A name that Tasty can't read gets no second report as an unknown one.
    ...['body / strong, boddy', '$body', '$body strong'].map((value) => ({
      filename: resolve('test/fixtures/style-values/component.ts'),
      code: wrap(value),
      errors: [{ messageId: 'tastyWarning' as const }],
    })),
    {
      filename: resolve('test/fixtures/style-values/component.ts'),
      code: wrap('boddy / strong'),
      errors: [{ messageId: 'unknownPreset', data: { name: 'boddy' } }],
    },
  ],
});

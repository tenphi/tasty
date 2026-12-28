import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './valid-transition.js';
import { SEMANTIC_TRANSITIONS } from '../constants.js';

const known = [...SEMANTIC_TRANSITIONS].join(', ');

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

tester.run('valid-transition', rule, {
  valid: [
    // Commas inside a timing function do not start a new transition.
    ...[
      'visibility .5s steps(2, start)',
      'opacity .2s cubic-bezier(0.5, 0.05, 0.3, 0.95)',
      'opacity .2s cubic-bezier(0.5, 0.05, 0.3, 0.95), visibility .5s steps(2, jump-end)',
      'opacity .2s linear(0, 0.25 25%, 1)',
      // A name works in any case.
      'Theme .2s, Opacity .2s, Text-Decoration-Color .2s, zIndex .2s',
      'None',
      'inherit',
      // The name can stand in any place.
      '0.2s fill',
      'ease-in fill $transition',
    ].map((value) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: '${value}' } });
      `,
    })),
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'fill 0.3s' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: '$$gradient-angle 0.3s' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: '##theme 0.3s' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: '$$rotation 0.2s ease-out, ##accent 0.3s' } });
      `,
    },
    // CSS property names, as in CSS and in camelCase.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'text-decoration-color 0.3s' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'color, text-underline-offset' } });
      `,
    },
    // Raw custom property — getTiming() handles the `--name` form.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: '--gradient-angle 0.3s' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'zIndex 0.2s, inset, text, gap' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'z-index 0.2s, mask-size 0.3s, maxHeight, gridTemplateColumns 0.3s' } });
      `,
    },
    // No Tasty transition name covers these, so the CSS name is the answer:
    // no `flow` / `gridColumns` / `gridRows` suggestion.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'flex-direction 0.2s, grid-auto-flow 0.2s' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'grid-template-columns 0.3s, grid-template-rows 0.3s' } });
      `,
    },
  ],
  invalid: [
    // What Tasty itself says about the parts of a transition.
    ...[
      [
        '0.2s ease-in',
        'it needs the name of a style or a property, such as "fill 0.2s" or "all 0.2s". A "$token" can\'t be the name.',
      ],
      ['fill / 0.2s', 'this style reads no slash. Write a space instead.'],
      [
        'fill 0.2s radius 0.2s',
        'a transition has one name, one easing and two times: the duration, then the delay. Write a comma before the next one, such as "fill 0.2s, radius 0.2s".',
      ],
    ].map(([value, text]) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: '${value}' } });
      `,
      errors: [
        {
          messageId: 'tastyWarning' as const,
          data: { warning: `transition="${value}": ${text}` },
        },
      ],
    })),
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: '0.2s fil' } });
      `,
      errors: [
        { messageId: 'unknownTransition', data: { name: 'fil', known } },
      ],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'foobar 0.3s' } });
      `,
      errors: [{ messageId: 'unknownTransition' }],
    },
    // Tasty reports what can't be a name, so the rule doesn't look for it.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: '#fff 0.3s' } });
      `,
      errors: [{ messageId: 'tastyWarning' }],
    },
    // Not Tasty transition names: Tasty emits them verbatim as CSS properties.
    // `flow` is in the CSS property dataset, but no browser implements it.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'flow 0.2s' } });
      `,
      errors: [
        { messageId: 'unknownTransition', data: { name: 'flow', known } },
      ],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'dimension 0.2s' } });
      `,
      errors: [
        { messageId: 'unknownTransition', data: { name: 'dimension', known } },
      ],
    },
    // A Tasty style, but not a transition name: it comes out as `svg-fill`.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'svgFill 0.2s' } });
      `,
      errors: [
        { messageId: 'unknownTransition', data: { name: 'svgFill', known } },
      ],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'gridColumns 0.3s, gridRows 0.3s' } });
      `,
      errors: [
        {
          messageId: 'unknownTransition',
          data: { name: 'gridColumns', known },
        },
        { messageId: 'unknownTransition', data: { name: 'gridRows', known } },
      ],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'background-color 0.3s' } });
      `,
      errors: [
        {
          messageId: 'preferSemanticTransition',
          suggestions: [
            {
              messageId: 'useSemantic',
              output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'fill 0.3s' } });
      `,
            },
          ],
        },
      ],
    },
    // A group after a function with commas is found at its real offset.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'opacity .2s steps(2, start), background-color 0.3s' } });
      `,
      errors: [
        {
          messageId: 'preferSemanticTransition',
          suggestions: [
            {
              messageId: 'useSemantic',
              output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'opacity .2s steps(2, start), fill 0.3s' } });
      `,
            },
          ],
        },
      ],
    },
    // A camelCase name with a semantic equivalent gets the same suggestion.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'boxShadow 0.2s' } });
      `,
      errors: [
        {
          messageId: 'preferSemanticTransition',
          suggestions: [
            {
              messageId: 'useSemantic',
              output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'shadow 0.2s' } });
      `,
            },
          ],
        },
      ],
    },
  ],
});

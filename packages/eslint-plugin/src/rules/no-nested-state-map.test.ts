import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './no-nested-state-map.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

tester.run('no-nested-state-map', rule, {
  valid: [
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            'hovered': '#blue',
            'hovered & pressed': '#red',
          },
        }});
      `,
    },
  ],
  invalid: [
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            'hovered': {
              _: '#blue',
              'pressed': '#red',
            },
          },
        }});
      `,
      errors: [
        {
          message:
            'The state "hovered" of "fill" has a state map as its value. Tasty ignores it. Write each state as a key of its own: "hovered & pressed".',
        },
      ],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { [STATE]: { pressed: '#red' } } } });
      `,
      errors: [{ messageId: 'nestedStateMap' }],
    },
    {
      // `valid-state-key` reports the key.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { '': { pressed: '#red' }, _: '#white' } } });
      `,
      errors: [{ messageId: 'nestedStateMap' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { _: { _: '#white', '@dark': '#black' } } } });
      `,
      errors: [
        {
          message:
            'The state "_" of "fill" has a state map as its value. Tasty ignores it. Write each state as a key of its own: "@dark".',
        },
      ],
    },
  ],
});

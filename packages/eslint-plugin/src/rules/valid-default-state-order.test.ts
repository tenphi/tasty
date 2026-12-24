import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './valid-default-state-order.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

tester.run('valid-default-state-order', rule, {
  valid: [
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { _: '#purple', hovered: '#danger' } } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { __: '#purple', hovered: '#danger' } } });
      `,
    },
    {
      // Ideal order: '__' floor first, '_' default right after it.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: {
            fill: { __: '#purple', _: '#surface', hovered: '#danger' },
          },
        });
      `,
    },
    {
      // Of Tasty 3: here `_` is the floor. valid-state-key reports the map.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { hovered: '#danger', '': '#a', _: '#b' } } });
      `,
    },
  ],
  invalid: [
    {
      // No '__': '_' must be first.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { hovered: '#danger', _: '#purple' } } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { _: '#purple', hovered: '#danger' } } });
      `,
      errors: [{ messageId: 'misplacedDefaultState' }],
    },
    {
      // Both '__' and '_' with no other states → '_' is redundant.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { __: '#purple', _: '#surface' } } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { __: '#purple' } } });
      `,
      errors: [{ messageId: 'redundantDefaultState' }],
    },
    {
      // (a) '_' before '__' with other states → move '__' to the top.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: {
            fill: { _: '#surface', __: '#purple', hovered: '#danger' },
          },
        });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: {
            fill: { __: '#purple', _: '#surface', hovered: '#danger' },
          },
        });
      `,
      errors: [{ messageId: 'misplacedFloorState' }],
    },
    {
      // (b) both '__' and '_' misplaced → move '__' to top (pass 1), then '_' to
      // index 1 (pass 2). Two fix passes → array form of `output`.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: {
            fill: { hovered: '#danger', _: '#surface', __: '#purple' },
          },
        });
      `,
      output: [
        `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: {
            fill: { __: '#purple', hovered: '#danger', _: '#surface' },
          },
        });
      `,
        `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: {
            fill: { __: '#purple', _: '#surface', hovered: '#danger' },
          },
        });
      `,
      ],
      errors: [{ messageId: 'misplacedFloorState' }],
    },
    {
      // (d) '__'-only map, '__' not first → move '__' to the top.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { hovered: '#danger', __: '#purple' } } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { __: '#purple', hovered: '#danger' } } });
      `,
      errors: [{ messageId: 'misplacedFloorState' }],
    },
  ],
});

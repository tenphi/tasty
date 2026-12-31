import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './valid-boolean-property.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

tester.run('valid-boolean-property', rule, {
  valid: [
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { border: true, radius: true, padding: true } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { hide: true, preset: true, borderTop: true, textOverflow: true } });
      `,
    },
    {
      // One side has the default of its shorthand.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { paddingTop: true, marginLeft: true, scrollMarginTop: true, top: true } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { align: true, justify: true, place: { _: 'start', wide: true } } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { alignItems: true, justifyContent: true, placeItems: true, rowGap: true, fontStyle: true } });
      `,
    },
    {
      // `false` is a tombstone on every property, `fill` included — only `true`
      // is restricted.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: false } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { textAlign: false } });
      `,
    },
  ],
  invalid: [
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { textAlign: true } });
      `,
      errors: [{ messageId: 'invalidBooleanTrue' }],
    },
    {
      // `fill` has no default color. Tasty ignores true, so reporting it
      // still prevents a silently missing background.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: true } });
      `,
      errors: [{ messageId: 'invalidBooleanTrue' }],
    },
    {
      // Unlike `color`, `svgFill` has no default color.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { svgFill: true } });
      `,
      errors: [{ messageId: 'invalidBooleanTrue' }],
    },
    {
      // Including in a state map, where it is just as invisible.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { _: '#surface', hovered: true } } });
      `,
      errors: [{ messageId: 'invalidBooleanTrue' }],
    },
  ],
});

import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './prefer-longhand-property.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

tester.run('prefer-longhand-property', rule, {
  valid: [
    // The longhands are the preferred form.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { flexGrow: 1, flexShrink: 0, flexBasis: 'auto' } });
      `,
    },
    // `flexShrink: 0` has no `flex` equivalent — this is exactly why the
    // longhands win.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { flexShrink: 0 } });
      `,
    },
    // Each longhand can carry its own state map.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { flexGrow: { _: 1, 'has-height': 0 } } });
      `,
    },
    // These leave no part out.
    ...[
      `'none'`,
      `'auto'`,
      `'inherit'`,
      `'1 1 calc(50% - 1x)'`,
      `{ _: '1 1 0', compact: 'none' }`,
    ].map(
      (value) => `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { flex: ${value} } });
      `,
    ),
    // Unrelated properties are untouched.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { flow: 'column', gap: '1x' } });
      `,
    },
  ],
  invalid: [
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { flex: { _: 'none', wide: '1' } } });
      `,
      errors: [{ messageId: 'preferLonghand' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { flex: '1 0' } });
      `,
      errors: [{ messageId: 'preferLonghand' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { flex: 0 } });
      `,
      errors: [{ messageId: 'preferLonghand' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { flex: { _: '1', collapsed: '0' } } });
      `,
      errors: [{ messageId: 'preferLonghand' }],
    },
  ],
});

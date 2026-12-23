import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './rules/prefer-shorthand-property.js';

/**
 * Style-object detection, exercised through `prefer-shorthand-property`.
 *
 * That rule is the right probe because it is the one that actually misfired:
 * it reports native CSS keys like `top` and `maxWidth`, which are exactly what
 * a DOM inline-style object is full of. `known-property` cannot catch this
 * regression — `top` and `maxWidth` are perfectly *known*, so it stays silent
 * either way.
 */
const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

// Under the old `/styles?$/i` name test, every one of these reported its CSS
// longhands as tasty violations.
const NOT_STYLE_OBJECTS = [
  // DOM inline style passed to a helper — the exact ResizeSensor shape.
  `
    import { tasty } from '@tastyle/react';
    const style = { position: 'absolute', top: '0px', maxWidth: '100%' };
    setStyle(element, style);
  `,
  // Singular name holding CSSProperties.
  `
    import { tasty } from '@tastyle/react';
    const hostStyle = { top: 0, left: 0, maxWidth: '100%' };
  `,
  // Singular with a suffix.
  `
    import { tasty } from '@tastyle/react';
    const styleChild = { top: '0px', left: '0px' };
  `,
  // Mixed case, still singular.
  `
    import { tasty } from '@tastyle/react';
    const baseSTYLE = { top: '0px' };
  `,
  // All-caps names were already excluded.
  `
    import { tasty } from '@tastyle/react';
    const BASE_STYLES = { top: '0px' };
  `,
];

tester.run('style-object detection', rule, {
  valid: NOT_STYLE_OBJECTS.map((code) => ({ code })),
  invalid: [
    // Exact `styles`.
    {
      code: `
        import { tasty } from '@tastyle/react';
        const styles = { top: '0px' };
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    // `*Styles` suffix.
    {
      code: `
        import { tasty } from '@tastyle/react';
        const buttonStyles = { top: '0px' };
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    // A `Styles` type annotation opts in regardless of the variable name.
    {
      code: `
        import { tasty } from '@tastyle/react';
        import type { Styles } from '@tastyle/react';
        const hostStyle: Styles = { top: '0px' };
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    // Still reported inside a real tasty call.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { top: '0px' } });
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
  ],
});

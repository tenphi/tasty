import { RuleTester } from '@typescript-eslint/rule-tester';
import { Linter } from 'eslint';
import plugin from './index.js';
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
  // The type of one value, which can be a state map.
  `
    import type { Styles } from '@tastyle/react';
    const inset: Styles['inset'] = { top: '0px' };
    const insets = { top: '0px' } satisfies Styles['inset'];
    const host = { top: '0px' } as CSSProperties;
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
    // `satisfies` and `as` say it too, wherever the object stands.
    {
      code: `
        import type { Styles } from '@tastyle/react';
        const HOST = { top: '0px' } satisfies Styles;
        const HOSTS = { a: { top: '0px' } } satisfies Record<string, Styles>;
        const host = () => wrap({ top: '0px' } as Styles);
      `,
      errors: [
        { messageId: 'preferShorthand' },
        { messageId: 'preferShorthand' },
        { messageId: 'preferShorthand' },
      ],
    },
    // Still reported inside a real tasty call.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { top: '0px' } });
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    // The styles that `configure()` takes. A recipe is merged with other styles,
    // so the longhand gets no fix there.
    {
      code: `
        import { configure } from '@tastyle/react';
        configure({
          tokens: { top: '0px' },
          recipes: { card: { backgroundColor: '#surface' } },
          globalStyles: { body: { backgroundColor: '#surface' } },
        });
      `,
      output: `
        import { configure } from '@tastyle/react';
        configure({
          tokens: { top: '0px' },
          recipes: { card: { backgroundColor: '#surface' } },
          globalStyles: { body: { fill: '#surface' } },
        });
      `,
      errors: [
        { messageId: 'preferShorthandExtending' },
        { messageId: 'preferShorthand' },
      ],
    },
  ],
});

it('says once that files that import from Tasty 3 are not checked', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const lint = (code: string) =>
    new Linter().verify(code, [
      {
        plugins: { tasty: plugin as never },
        rules: plugin.configs.recommended.rules as never,
      },
    ]);

  lint(`import { Card } from '@tenphi/tasty-cards';`);
  expect(warn).not.toHaveBeenCalled();

  const code = `import { tasty } from '@tenphi/tasty'; tasty({ styles: { boarder: true } });`;
  expect(lint(code)).toEqual([]);
  lint(`import { tastyStatic } from '@tenphi/tasty/static';`);
  expect(warn).toHaveBeenCalledOnce();
  expect(warn.mock.lastCall?.[0]).toContain("'@tenphi/tasty' is Tasty 3");
  warn.mockRestore();
});

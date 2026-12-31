import * as parser from '@typescript-eslint/parser';
import { RuleTester } from '@typescript-eslint/rule-tester';
import { Linter } from 'eslint';
import plugin from './index.js';
import rule from './rules/prefer-shorthand-property.js';

/**
 * Style-object detection, exercised through `prefer-shorthand-property`.
 *
 * That rule is the right probe because it is the one that actually misfired:
 * it reports native CSS keys like `fontSize` and `flexDirection`, which are exactly what
 * a DOM inline-style object is full of. `known-property` cannot catch this
 * regression — `fontSize` and `flexDirection` are perfectly *known*, so it stays silent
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
    const style = { position: 'absolute', fontSize: '14px', flexDirection: 'column' };
    setStyle(element, style);
  `,
  // Singular name holding CSSProperties.
  `
    import { tasty } from '@tastyle/react';
    const hostStyle = { fontSize: 14, fontWeight: 600, flexDirection: 'column' };
  `,
  // Singular with a suffix.
  `
    import { tasty } from '@tastyle/react';
    const styleChild = { fontSize: '14px', fontWeight: 600 };
  `,
  // Mixed case, still singular.
  `
    import { tasty } from '@tastyle/react';
    const baseSTYLE = { fontSize: '14px' };
  `,
  // The type of one value, which can be a state map.
  `
    import type { Styles } from '@tastyle/react';
    const font: Styles['font'] = { fontSize: '14px' };
    const fonts = { fontSize: '14px' } satisfies Styles['font'];
    const host = { fontSize: '14px' } as CSSProperties;
  `,
  // All-caps names were already excluded.
  `
    import { tasty } from '@tastyle/react';
    const BASE_STYLES = { fontSize: '14px' };
  `,
];

tester.run('style-object detection', rule, {
  valid: NOT_STYLE_OBJECTS.map((code) => ({ code })),
  invalid: [
    // Exact `styles`.
    {
      code: `
        import { tasty } from '@tastyle/react';
        const styles = { fontSize: '14px' };
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    // `*Styles` suffix.
    {
      code: `
        import { tasty } from '@tastyle/react';
        const buttonStyles = { fontSize: '14px' };
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    // A `Styles` type annotation opts in regardless of the variable name.
    {
      code: `
        import { tasty } from '@tastyle/react';
        import type { Styles } from '@tastyle/react';
        const hostStyle: Styles = { fontSize: '14px' };
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    // `satisfies` and `as` say it too, wherever the object stands.
    {
      code: `
        import type { Styles } from '@tastyle/react';
        const HOST = { fontSize: '14px' } satisfies Styles;
        const HOSTS = { a: { fontSize: '14px' } } satisfies Record<string, Styles>;
        const host = () => wrap({ fontSize: '14px' } as Styles);
      `,
      errors: [
        { messageId: 'preferShorthand' },
        { messageId: 'preferShorthand' },
        { messageId: 'preferShorthand' },
      ],
    },
    // A type around an argument changes nothing.
    {
      code: `
        import { tasty, useGlobalStyles, useStyles } from '@tastyle/react';
        import { tastyStatic } from '@tastyle/compiler/static';
        tasty({ styles: { fontSize: '14px' } } as const);
        tasty(Base, { variants: { a: { fontSize: '14px' } } } as const);
        useStyles({ fontSize: '14px' } as const);
        useGlobalStyles('h1', { fontSize: '14px' } as const);
        tastyStatic({ fontSize: '14px' } as const);
        tastyStatic(base, { fontSize: '14px' } as const);
      `,
      errors: [
        { messageId: 'preferShorthand' },
        { messageId: 'preferShorthandExtending' },
        { messageId: 'preferShorthand' },
        { messageId: 'preferShorthand' },
        { messageId: 'preferShorthand' },
        { messageId: 'preferShorthandExtending' },
      ],
    },
    // Still reported inside a real tasty call.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fontSize: '14px' } });
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    // The styles that `configure()` takes. A recipe is merged with other styles,
    // so the longhand gets no fix there.
    {
      code: `
        import { configure } from '@tastyle/react';
        configure({
          tokens: { fontSize: '14px' },
          recipes: { card: { backgroundColor: '#surface' } },
          globalStyles: { body: { backgroundColor: '#surface' } },
        });
      `,
      output: `
        import { configure } from '@tastyle/react';
        configure({
          tokens: { fontSize: '14px' },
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

it('reads each variable once when variables take turns', () => {
  const names = [...'abcdefghij'];
  // Every variable gets the value of three others, as in a generated parser.
  const turns = [1, 2, 3].flatMap((step) =>
    names.map((name, i) => `${name} = ${names[(i + step) % names.length]};`),
  );
  const code = `
    import { mergeStyles } from '@tastyle/react';
    export function merge() {
      let ${names.join(', ')};
      ${turns.join(' ')}
      a = { fontSize: '14px' };
      return FINAL;
    }
  `;
  const lint = (final: string) =>
    new Linter()
      .verify(code.replace('FINAL', final), {
        plugins: { tasty: plugin as never },
        rules: { 'tasty/prefer-shorthand-property': 'error' },
      })
      .map(({ message }) => message);

  // With a path for each order of the variables, this took minutes.
  expect(lint('b')).toEqual([]);
  expect(lint('mergeStyles(b)')).toEqual([expect.stringContaining('fontSize')]);
});

it(
  'reads the type of a constant once for all of its objects',
  { timeout: 5000 },
  () => {
    const names = Array.from({ length: 1000 }, (_, i) => `item${i}`);
    const code = `
    import { tasty } from '@tastyle/react';
    export const items = {
      ${names.map((name) => `${name}: { fontSize: 14 },`).join('\n')}
    } as {
      ${names.map((name) => `${name}: { fontSize: number };`).join('\n')}
    };
  `;
    // Once for each object, this took half a minute.
    const messages = new Linter().verify(code, {
      languageOptions: { parser },
      plugins: { tasty: plugin as never },
      rules: plugin.configs.recommended.rules as never,
    });
    expect(messages).toEqual([]);
  },
);

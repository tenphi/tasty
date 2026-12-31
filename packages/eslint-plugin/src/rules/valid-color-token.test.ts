import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Linter } from 'eslint';
import parser from '@typescript-eslint/parser';
import { RuleTester } from '@typescript-eslint/rule-tester';
import plugin from '../index.js';
import { BUILT_IN_COLOR_TOKENS } from '../constants.js';
import rule from './valid-color-token.js';

// A project outside this repo, so no installed `@tastyle/core` contributes the
// config it ships: the project's own `tokens` list is the only one that applies.
const root = mkdtempSync(join(tmpdir(), 'tasty-color-tokens-'));
writeFileSync(join(root, 'package.json'), '{}');
writeFileSync(
  join(root, 'tasty.config.json'),
  JSON.stringify({ tokens: ['#surface'] }),
);
const filename = join(root, 'component.ts');
const tsxFilename = join(root, 'component.tsx');

afterAll(() => rmSync(root, { recursive: true, force: true }));

function style(value: string, property = 'fill') {
  return {
    code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${property}: '${value}' } });
      `,
    filename,
  };
}

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

tester.run('valid-color-token', rule, {
  valid: [
    style('#surface'),
    // Tasty provides these without configuration.
    ...[...BUILT_IN_COLOR_TOKENS].map(style),
    style('#white.5'),
    style('#black.05'),
    style('#clear.5'),
    style('#border.$fade'),
    style('#outline.150'),
    style('##white'),
    style('(#outline, #border)'),
    style('#surface.5', 'svgFill'),
    // A name can have every character that CSS takes.
    style("#имя.5', '#имя': '#white"),
    {
      code: `
        import { configure } from '@tastyle/react';
        configure({
          tokens: { '#accent': '#white' },
          globalStyles: { body: { fill: '#accent' } },
        });
      `,
      filename,
    },
    // Keyframes and definitions declare tokens too.
    ...[
      `tasty({ styles: { '@keyframes': { pulse: { to: { '#glow': 'red' } } } } });`,
      `tasty({ styles: { '@property': { '#glow': { inherits: false } } } });`,
      `useKeyframes({ to: { '#glow': 'red' } });`,
      `configure({ properties: { '#glow': { inherits: false } } });`,
      `useProperty('#glow', { inherits: false });`,
    ].map((declaration) => ({
      code: `
        import { configure, tasty, useKeyframes, useProperty } from '@tastyle/react';
        tasty({ styles: { fill: '#glow' } });
        ${declaration}
      `,
      filename,
    })),
    // So do the tokens and the token props of a component.
    ...[
      `tasty({ tokens: { '#glow': 'red' } });`,
      `tasty(Base, { tokenProps: ['size', 'glowColor'] as const });`,
      `tasty({ tokenProps: { tone: '#glow' } });`,
      `<Card tokens={{ '#glow': color }} />;`,
      `<Card tokens={{ ['#glow']: color } as Tokens} />;`,
      `<Card style={{ ['--glow-color' as string]: color }} />;`,
    ].map((declaration) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '#glow' } });
        ${declaration}
      `,
      filename: tsxFilename,
    })),
    // An SVG paint server reference, not a color token.
    style('url(#gradient)', 'svgFill'),
  ],
  invalid: [
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: { fill: '#glow', '@keyframes': { '#glow': { to: { fill: 'red' } } } },
        });
      `,
      filename,
      errors: [{ messageId: 'unknownToken' }],
    },
    {
      ...style('#whitee'),
      errors: [{ messageId: 'unknownToken' }],
    },
    {
      ...style('#whitee', 'svgFill'),
      errors: [{ messageId: 'unknownToken' }],
    },
    {
      ...style('#outlines.5'),
      errors: [{ messageId: 'unknownToken' }],
    },
  ],
});

it('accepts the #clear token prefer-custom-property-syntax fixes transparent to', () => {
  const linter = new Linter({ cwd: root });
  const { output, messages } = linter.verifyAndFix(
    `import { tasty } from '@tastyle/react';
tasty({ styles: { fill: 'transparent', color: 'currentColor' } });`,
    [
      {
        files: ['**/*.ts'],
        languageOptions: { parser },
        plugins: { tasty: plugin },
        rules: {
          'tasty/prefer-custom-property-syntax': 'error',
          'tasty/valid-color-token': 'error',
        },
      },
    ],
    { filename },
  );

  expect(output).toContain(`fill: '#clear', color: '#current'`);
  expect(messages).toEqual([]);
});

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RuleTester } from '@typescript-eslint/rule-tester';
import { BUILT_IN_CUSTOM_PROPERTIES } from '../constants.js';
import rule from './valid-custom-property.js';

// A project outside this repo, so no installed `@tastyle/core` contributes the
// config it ships: the project's own `tokens` list is the only one that applies.
const root = mkdtempSync(join(tmpdir(), 'tasty-custom-properties-'));
writeFileSync(join(root, 'package.json'), '{}');
writeFileSync(
  join(root, 'tasty.config.json'),
  JSON.stringify({
    tokens: ['$space'],
    importSources: ['@my/ds'],
    styleFunctions: { component: { argument: 0, kind: 'options' } },
  }),
);
const filename = join(root, 'component.ts');
const tsxFilename = join(root, 'component.tsx');

/** A reference to `$progress` with a declaration elsewhere in the file. */
function declared(declaration: string) {
  return {
    code: `
        import { tasty } from '@tastyle/react';
        const Progress = tasty({ styles: { width: '$progress' } });
        ${declaration}
      `,
    filename: tsxFilename,
  };
}

afterAll(() => rmSync(root, { recursive: true, force: true }));

function style(property: string, value: string) {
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

tester.run('valid-custom-property', rule, {
  valid: [
    style('padding', '$space'),
    // Tasty registers these without configuration.
    ...[...BUILT_IN_CUSTOM_PROPERTIES].map((name) => style('gap', name)),
    style('transition', '$$radius 0.2s'),
    // A transition reads its duration from these.
    style('transition', 'fill ($fill-transition, $transition) ease 0.2s'),
    style('transition', '$$space ($space-transition, $transition) ease'),
    style('transitionDuration', '$max-height-transition'),
    style('width', 'calc($gap * 2 + $border-width)'),
    style('fontFamily', '"Inter", $font-sans-fallback'),
    // `tokens` props and options declare custom properties, as does a raw
    // custom property in an inline `style`.
    declared('<Progress tokens={{ $progress: `${percent}%` }} />;'),
    declared(`<Progress tokens={{ ['$progress']: value } as Tokens} />;`),
    declared(`<div style={{ '--progress': value }} />;`),
    declared(`<div style={{ ['--progress' as string]: value }} />;`),
    declared(
      `tasty({ tokens: { $progress: '0%' }, styles: { fill: '#purple' } });`,
    ),
    declared(`tasty({ tokenProps: ['progress'] as const, styles: {} });`),
    declared(`tasty(Bar, { tokenProps: { value: '$progress' } });`),
    // The options of a function that the project configures.
    declared(`import { component } from '@my/ds';
      component({ tokens: { $progress: '0%' }, styles: {} });`),
    {
      code: `
        import { tastyStatic } from '@tastyle/compiler/static';
        tastyStatic({
          '$turn-ref': '$turn',
          width: '$size',
          animation: 'turn 1s',
          '@keyframes': { turn: { to: { $turn: '360deg' } } },
          '@property': { $size: { syntax: '<length>', initialValue: '1px' } },
        });
      `,
      filename,
    },
    {
      code: `
        import { useProperty, useStyles } from '@tastyle/react';
        useProperty('$size', { syntax: '<length>', initialValue: '1px' });
        useStyles({ width: '$size' });
      `,
      filename,
    },
    // `configure()` declares its tokens for the whole app, this file included.
    ...['tokens', 'replaceTokens'].map((option) => ({
      code: `
        import { configure } from '@tastyle/react';
        configure({
          ${option}: { $progress: '4x' },
          recipes: { card: { padding: '$progress' } },
        });
      `,
      filename,
    })),
    {
      code: `
        import type { Styles } from '@tastyle/react';
        export const CARD_STYLES: Styles = { $gap: '1x', padding: '$gap' };
      `,
      filename,
    },
  ],
  invalid: [
    ...[
      // Only `$` keys of `tokens` and `--` keys of `style` declare anything.
      `<Progress tokens={{ progress: value }} />;`,
      `<Progress style={{ progress: value, $progress: value }} />;`,
      `<Progress data={{ $progress: value }} />;`,
      `notTasty({ tokens: { $progress: '0%' } });`,
      `tasty({ tokenProps: ['progressColor', 'Progress'] });`,
    ].map((declaration) => ({
      ...declared(declaration),
      errors: [
        {
          messageId: 'unknownProperty' as const,
          data: { token: '$progress' },
        },
      ],
    })),
    {
      code: `
        import { configure } from '@tastyle/react';
        configure({
          units: { $progress: '4x' },
          globalStyles: { body: { padding: '$progress' } },
        });
      `,
      filename,
      errors: [{ messageId: 'unknownProperty' }],
    },
    {
      ...style('gap', '$gapp'),
      errors: [{ messageId: 'unknownProperty' }],
    },
    {
      ...style('transition', '$$radiuss 0.2s'),
      errors: [{ messageId: 'unknownProperty' }],
    },
    {
      ...style('transition', 'fill ($fil-transition, $transition) ease'),
      errors: [
        { messageId: 'unknownProperty', data: { token: '$fil-transition' } },
      ],
    },
    {
      ...style('fill', '#white.$fade'),
      errors: [{ messageId: 'unknownProperty' }],
    },
  ],
});

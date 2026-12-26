import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './valid-styles-structure.js';

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 2024, sourceType: 'module' },
});

const wrap = (styles: string) => `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${styles} } });
      `;

const configure = (options: string) => `
        import { configure } from '@tastyle/react';
        configure({ ${options} });
      `;

tester.run('valid-styles-structure', rule, {
  valid: [
    wrap(`'@keyframes': { fade: { from: { opacity: 0 } } }`),
    wrap(`'@keyframes': { fade: { from: FROM, to: { opacity: 1 } } }`),
    wrap(`'@property': { '$elevation': { syntax: '<number>' } }`),
    wrap(`'@property': { '#_accent-2': { inherits: false }, [NAME]: {} }`),
    configure(`keyframes: { fade: { from: { opacity: 0 } } }`),
    configure(`properties: { '$angle': { syntax: '<angle>' } }`),
    wrap(`'@font-face': { Inter: { src: 'url(/inter.woff2)' } }`),
    wrap(`'@counter-style': { dashes: { system: 'cyclic', symbols: '"—"' } }`),
    wrap(
      `'@function': { $$negative: { args: ['$value'], result: '(-1 * $value)' } }`,
    ),

    // `recipe` takes a string.
    wrap(`recipe: 'card elevated'`),
    wrap(`recipe: \`card\``),
    wrap(`recipe: \`card ${'${SIZE}'}\``),
    wrap(`recipe: CARD_RECIPE`),
    wrap(`recipe: isCard ? 'card' : 'panel'`),

    // A state alias takes a string, and a variable may hold one.
    wrap(`'@mobile': '@media(w < 600px)'`),
    wrap(`'@mobile': MOBILE`),

    // Ordinary styles are untouched.
    wrap(`padding: '2x'`),

    // A name can be a misspelled style too: `known-property` reports it.
    wrap(`hovered: { fill: '#a' }`),

    // A value the plugin cannot see into may well evaluate to an object.
    `
        import { tasty } from '@tastyle/react';
        const faces = { Inter: { src: 'url(a.woff2)' } };
        tasty({ styles: { '@font-face': faces } });
      `,
    `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { '@counter-style': theme.counters } });
      `,
    `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { '@function': buildFns() } });
      `,
  ],
  invalid: [
    // A state goes into the value of a style.
    ...[
      ':hover',
      '.active',
      '[open]',
      '!hovered',
      'theme=danger',
      'hovered & pressed',
      '@media(w < 600px)',
    ].flatMap((key) =>
      [
        wrap(`'${key}': { padding: '1x' }`),
        wrap(`Icon: { '${key}': { padding: '1x' } }`),
      ].map((code) => ({
        code,
        errors: [
          {
            messageId: 'stateKeyAtTopLevel' as const,
            data: { key, example: `_: '#white', '${key}': '#gray'` },
          },
        ],
      })),
    ),
    // These are no states, so the advice is not to use them as one.
    ...['::before', '.icon .label', ':hover > span'].map((key) => ({
      code: wrap(`'${key}': { padding: '1x' }`),
      errors: [{ messageId: 'selectorAtTopLevel' as const, data: { key } }],
    })),
    ...['_', '__'].map((key) => ({
      code: wrap(`${key}: { padding: '1x' }`),
      errors: [
        {
          messageId: 'stateKeyAtTopLevel' as const,
          data: { key, example: `_: '#white'` },
        },
      ],
    })),

    // Tasty ignores an object at any other `@` key.
    ...[
      `'@fontFace': { Inter: { src: 'url(a.woff2)' } }`,
      `'@keyframe': { fade: { from: { opacity: 0 } } }`,
      `'@mobile': { padding: '1x' }`,
      `'@media (max-width: 600px)': { padding: '1x' }`,
      `Icon: { '@properties': { '$x': { syntax: '<number>' } } }`,
    ].map((styles) => ({
      code: wrap(styles),
      errors: [{ messageId: 'unknownSpecialKey' as const }],
    })),
    ...[
      `'@fontFace': { Inter: { src: 'url(a.woff2)' } } as const`,
      `'@mobile': ({ padding: '1x' } satisfies Styles)`,
    ].map((styles) => ({
      code: wrap(styles),
      filename: 'file.ts',
      errors: [{ messageId: 'unknownSpecialKey' as const }],
    })),

    // A step is a styles object, not a CSS string.
    ...[
      wrap(`'@keyframes': { fade: { from: 'opacity: 0' } }`),
      wrap(`'@keyframes': { fade: { from: \`opacity: ${'${FROM}'}\` } }`),
      configure(`keyframes: { fade: { from: 'opacity: 0' } }`),
      `
        import { useKeyframes } from '@tastyle/react';
        useKeyframes({ from: 'opacity: 0' });
      `,
    ].map((code) => ({
      code,
      errors: [
        { messageId: 'stringKeyframesStep' as const, data: { step: 'from' } },
      ],
    })),

    // `@property` names a token, with its sigil.
    ...['--angle', 'angle', '$2x', '$$angle', '#a.5'].flatMap((name) =>
      [
        wrap(`'@property': { '${name}': { syntax: '<angle>' } }`),
        configure(`properties: { '${name}': { syntax: '<angle>' } }`),
      ].map((code) => ({
        code,
        errors: [{ messageId: 'invalidPropertyName' as const, data: { name } }],
      })),
    ),

    // Structure validation for each at-rule.
    {
      code: wrap(`'@keyframes': 'nope'`),
      errors: [{ messageId: 'invalidKeyframesStructure' }],
    },
    {
      code: wrap(`'@property': 'nope'`),
      errors: [{ messageId: 'invalidPropertiesStructure' }],
    },
    {
      code: wrap(`'@font-face': 'nope'`),
      errors: [{ messageId: 'invalidFontFaceStructure' }],
    },
    {
      code: wrap(`'@counter-style': 'nope'`),
      errors: [{ messageId: 'invalidCounterStyleStructure' }],
    },
    {
      code: wrap(`'@function': 'nope'`),
      errors: [{ messageId: 'invalidFunctionStructure' }],
    },
    ...[`{ card: true }`, `['card']`, `5`].map((recipe) => ({
      code: wrap(`recipe: ${recipe}`),
      errors: [{ messageId: 'recipeNotString' as const }],
    })),
    // An array is conclusively not a descriptor object.
    {
      code: wrap(`'@font-face': ['nope']`),
      errors: [{ messageId: 'invalidFontFaceStructure' }],
    },
  ],
});

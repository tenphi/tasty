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

    // `no-nested-selector` reports a selector.
    wrap(`':hover': { padding: '1x' }`),
    wrap(`'.active': { padding: '1x' }`),
    wrap(`'[open] > span': { padding: '1x' }`),
    wrap(`'> span': { padding: '1x' }`),

    // These remove the styles of the key below.
    wrap(`'hovered & pressed': null, '[open]': false`),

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
      ['[open]', 'is a selector, so Tasty ignores it. Write the state'],
      ['!hovered', 'is a state, so Tasty ignores it. Write the state'],
      ['theme=danger', 'is a state, so Tasty ignores it. Write the state'],
      ['hovered & pressed', 'is a state, so Tasty ignores it. Write the state'],
      [
        '@media(w < 600px)',
        "can't have styles, so Tasty ignores it. Write a state",
      ],
      ['@mobile', "can't have styles, so Tasty ignores it. Write a state"],
    ].map(([key, text]) => ({
      code: wrap(`'${key}': { padding: '1x' }`),
      errors: [
        {
          message: `Style key "${key}" ${text} in a value: fill: { '${key}': … }.`,
        },
      ],
    })),
    {
      code: wrap(`Icon: { '[open]': { padding: '1x' } }`),
      errors: [
        {
          message: `Style key "[open]" is a selector, so Tasty ignores it. Write the state in a value: fill: { '@own([open])': … }.`,
        },
      ],
    },
    ...['_', '__'].map((key) => ({
      code: wrap(`${key}: { padding: '1x' }`),
      errors: [
        {
          messageId: 'stateKeyAtTopLevel' as const,
          data: { key },
        },
      ],
    })),

    // Tasty ignores an object at any other `@` key.
    ...[
      ['@fontFace', `{ Inter: { src: 'url(a.woff2)' } }`, '@font-face'],
      ['@keyframe', `{ fade: { from: { opacity: 0 } } }`, '@keyframes'],
      ['@properties', `{ $x: { syntax: '<number>' } } as const`, '@property'],
    ].map(([key, value, atRule]) => ({
      code: wrap(`'${key}': ${value}`),
      filename: 'file.ts',
      errors: [
        {
          message: `Style key "${key}" can't have styles, so Tasty ignores it. Write '${atRule}': { name: … }.`,
        },
      ],
    })),
    ...[
      `'@media (max-width: 600px)': { padding: '1x' }`,
      `'@mobile': ({ padding: '1x' } satisfies Styles)`,
    ].map((styles) => ({
      code: wrap(styles),
      filename: 'file.ts',
      errors: [{ messageId: 'tastyWarning' as const }],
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
    ...['--angle', 'angle', '$-x', '$$angle', '#a.5'].flatMap((name) =>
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

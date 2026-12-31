import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './known-property.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

tester.run('known-property', rule, {
  valid: [
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '#purple', padding: '2x' } });
      `,
    },
    // Tasty's own name for the native SVG `fill` (its `fill` is the background)
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { Svg: { $: '> svg', svgFill: '#current' } } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { display: 'flex', gap: '2x', flow: 'column' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { Title: { preset: 'h3' } } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { '$spacing': '2x' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { '#accent': 'purple' } });
      `,
    },
    ...['$2x', '#text-é', '--Name', '---name', '$a\\\\.b', '-webkit-mask'].map(
      (key) => ({
        code: `
          import { tasty } from '@tastyle/react';
          tasty({ styles: { '${key}': '2x' } });
        `,
      }),
    ),
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { '@keyframes': { pulse: {} } } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { recipe: 'card' } });
      `,
    },
    // SVG presentation attributes are valid
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { strokeWidth: '2', stroke: '#purple', fillOpacity: '0.5' } });
      `,
    },
    // Modern CSS the hand-maintained property list used to reject
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { mask: 'url(#m)', maskSize: 'cover', maskMode: 'alpha' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { anchorName: '--trigger', positionArea: 'block-end', positionTryFallbacks: 'flip-block' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { viewTransitionName: 'card', fieldSizing: 'content', textBox: 'trim-both cap alphabetic' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { cornerShape: 'squircle', readingFlow: 'grid-order', interpolateSize: 'allow-keywords' } });
      `,
    },
    // SVG geometry properties are real CSS properties in SVG 2
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { cx: '50%', cy: '50%', r: '40%', d: 'path("M0 0")' } });
      `,
    },
    // Not a tasty call — should be ignored
    {
      code: `
        const tasty = (x) => x;
        tasty({ styles: { colour: '#purple' } });
      `,
    },
    // A map of style objects is not itself a style object: its keys are
    // variant names, and a value that names a shared constant is opaque.
    {
      code: `
        import type { Styles } from '@tastyle/react';
        export const ITEM_VARIANTS: Record<ItemVariant, Styles> = {
          'current.item': CURRENT_ITEM_STYLES,
          default: { fill: '#purple' },
        };
      `,
    },
    {
      code: `
        import type { Styles } from '@tastyle/react';
        const BLOCKS: { [key: string]: Styles } = { header: { padding: '2x' } };
      `,
    },
    // `no-nested-selector` reports a selector.
    `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { '#id > a': { fill: '#a' }, '> a': { fill: '#a' }, '*': { fill: '#a' } } });
      `,
    // `valid-styles-structure` reports a key that can only be a state.
    `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ':hover': { fill: '#a' }, 'hovered & pressed': { fill: '#a' } } });
      `,
    // An unannotated constant is a shared value, not a style object by name.
    `const CARD_STYLES = { colour: '#purple' };`,
  ],
  invalid: [
    {
      // At-rule descriptors are not properties: a style rule cannot declare them.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { prefix: '1x', suffix: 'auto', symbols: 'x', src: 'none', fontWeight: 600 } });
      `,
      errors: [
        { messageId: 'unknownProperty', data: { name: 'prefix' } },
        { messageId: 'unknownProperty', data: { name: 'suffix' } },
        { messageId: 'unknownProperty', data: { name: 'symbols' } },
        { messageId: 'unknownProperty', data: { name: 'src' } },
      ],
    },
    {
      // The annotation is read before the constant-case exclusion.
      code: `
        import type { Styles } from '@tastyle/react';
        export const CARD_STYLES: Styles = { colour: '#purple' };
      `,
      errors: [{ messageId: 'unknownProperty', data: { name: 'colour' } }],
    },
    {
      // The values of a `Record<K, Styles>` are the style objects.
      code: `
        import type { Styles } from '@tastyle/react';
        export const ITEM_VARIANTS: Record<string, Styles> = {
          'current.item': { colour: '#purple' },
          Primary: { boarder: true },
        };
      `,
      errors: [
        { messageId: 'unknownProperty', data: { name: 'colour' } },
        { messageId: 'unknownProperty', data: { name: 'boarder' } },
      ],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { colour: '#purple' } });
      `,
      errors: [{ messageId: 'unknownProperty', data: { name: 'colour' } }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { boarder: true } });
      `,
      errors: [{ messageId: 'unknownProperty', data: { name: 'boarder' } }],
    },
    // A state map for a value hides no typo, wherever the styles are.
    ...[
      `tasty({ styles: { colour: { _: '#purple', hovered: '#blue' } } });`,
      `tasty({ variants: { danger: { colour: { _: '#purple' } } } });`,
      `configure({ recipes: { card: { colour: { _: '#purple' } } } });`,
    ].map((call) => ({
      code: `
        import { configure, tasty } from '@tastyle/react';
        ${call}
      `,
      errors: [
        { messageId: 'unknownProperty' as const, data: { name: 'colour' } },
      ],
    })),
    // A name with styles in it is a state or a sub-element in the wrong form.
    // Not a token: `--$name` and `--name.a` are no names in CSS.
    ...['$$name', '#name.a'].map((name) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { '${name}': '2x' } });
      `,
      errors: [{ messageId: 'unknownProperty' as const, data: { name } }],
    })),
    ...[
      `hovered: { fill: '#a' }`,
      `hovered: { colour: '#a', padding: '1x' }`,
      `hovered: { Title: { fill: '#a' } }`,
      `hovered: { $gap: '1x' }`,
    ].map((styles) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${styles} } });
      `,
      errors: [{ messageId: 'stateBlock' as const, data: { name: 'hovered' } }],
    })),
    // Without a style in it, the object is a state map.
    ...[
      `{ hovered: '#a' }`,
      `{ _: '#a', filter: '#b' }`,
      `{ '@mobile': '#a' }`,
    ].map((map) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { colour: ${map} } });
      `,
      errors: [
        { messageId: 'unknownProperty' as const, data: { name: 'colour' } },
      ],
    })),
    // A near-miss of a modern property is still a typo — widening the list to cover
    // `maskSize` must not turn the rule into a pass-through for anything camelCase.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { markSize: 'cover' } });
      `,
      errors: [{ messageId: 'unknownProperty', data: { name: 'markSize' } }],
    },
  ],
});

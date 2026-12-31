import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './require-default-state.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

tester.run('require-default-state', rule, {
  valid: [
    // State map with a '_' default
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            'hovered': '#blue',
          },
        }});
      `,
    },
    // The default state of Tasty 3, which valid-state-key reports
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { '': '#white', hovered: '#blue' } } });
      `,
    },
    // State map with a '__' fallback floor instead of a '_' default
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          inset: {
            '__': 'auto',
            '@(scroll-state(stuck: top))': '0 auto auto auto',
          },
        }});
      `,
    },
    // Both '__' floor and '_' default present
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            '__': '#white',
            _: '#gray',
            'hovered': '#blue',
          },
        }});
      `,
    },
    // A recipe is merged with other styles, which may have the default
    {
      code: `
        import { configure } from '@tastyle/react';
        configure({ recipes: { active: { fill: { hovered: '#blue' } } } });
      `,
    },
    // Extending a component: omitting the default is intentional
    {
      code: `
        import { tasty } from '@tastyle/react';
        const Base = tasty({ styles: { fill: { _: '#white' } } });
        tasty(Base, { styles: {
          fill: {
            'hovered': '#blue',
          },
        }});
      `,
    },
    // Non-tasty code is ignored
    {
      code: `
        const obj = { fill: { 'hovered': 'red' } };
      `,
    },
    // A `styles` prop is an extension layer: the component it lands on already
    // provides the normal-state value, so omitting '_' is intentional here for
    // the same reason it is in `tasty(Base, {…})`.
    {
      code: `
        import { Card } from './card';
        const view = <Card styles={{ fill: { 'hovered': '#blue' } }} />;
      `,
    },
    // Another default has a value, or the styles below can have the state.
    `import { tasty } from '@tastyle/react';
      tasty({ styles: { fill: { _: undefined, __: '#white', hovered: '#blue' } } });`,
    `const CARD: Styles = { fill: { _: null, hovered: '#blue' } };`,
    // The shorthand gives the default, which `_: false` would turn off.
    ...[
      `fill: '#white', backgroundColor: { _: null, hovered: '#blue' }`,
      `backgroundColor: { hovered: '#blue' }, fill: { _: '#white' }`,
      `preset: 'h1', fontWeight: { hovered: 700 }`,
      `preset: 'h1', fontFamily: { _: null, hovered: 'serif' }`,
      `padding: '1x', paddingTop: { hovered: '2x' }`,
      `padding: '1x', inlinePadding: { hovered: '2x' }`,
      `overflow: 'hidden', overflowX: { hovered: 'auto' }`,
      `place: 'center', align: { hovered: 'start' }`,
      `placeSelf: 'center', alignSelf: { hovered: 'start' }`,
      `radius: true, borderTopLeftRadius: { hovered: 0 }`,
    ].map(
      (styles) => `import { tasty } from '@tastyle/react';
      tasty({ styles: { ${styles} } });`,
    ),
    // `hide` needs no default: the element is shown.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { display: 'grid', hide: { compact: true } } });
      `,
    },
    // A base map extends the map of the variant.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: { border: { 'type=primary': '#clear' } },
          variants: { primary: { border: { _: '#white.2' } } },
        });
      `,
    },
    // The same in a sub-element.
    `import { tasty } from '@tastyle/react';
      tasty({
        styles: { Row: { Icon: { color: { hovered: '#purple' } } } },
        variants: { primary: { Row: { Icon: { color: '#white' } } } },
      });`,
    // The map extends the one of the recipe next to it.
    `import { tasty } from '@tastyle/react';
      tasty({ styles: {
        recipe: 'input',
        border: { invalid: '#danger' },
        Icon: { recipe: 'icon', color: { invalid: '#danger' } },
      } });`,
    // A spread may carry the default.
    {
      code: `
        import type { Styles } from '@tastyle/react';
        export const BASE_STYLES: Styles = {
          fill: { _: '#clear', hovered: '#surface-2' },
        };
        export const CLEAR_STYLES: Styles = {
          ...BASE_STYLES,
          fill: {
            ...(BASE_STYLES.fill as Record<string, string>),
            'selected & disabled': '#surface-3',
          },
        };
      `,
    },
    // The default is that of the base, also with a type around the styles.
    {
      code: `
        import { tastyStatic } from '@tastyle/compiler/static';
        const active = tastyStatic(base, { fill: { hovered: '#blue' } } satisfies Styles);
      `,
    },
  ],
  invalid: [
    // A default state that does nothing is none.
    ...['undefined', 'null'].map((value) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { _: ${value}, hovered: '#blue' } } });
      `,
      errors: [
        {
          messageId: 'emptyDefaultState' as const,
          data: { property: 'fill', state: '_', value },
        },
      ],
    })),
    // The logical size does nothing next to `width`, so it gives no default.
    // Two styles for different sides give none to each other.
    ...[
      `width: '10x', inlineSize: { hovered: '20x' }`,
      `paddingLeft: '1x', paddingTop: { hovered: '2x' }`,
      `place: 'center', alignSelf: { hovered: 'start' }`,
      // These begin with the name of a style that doesn't set them.
      `stroke: '#a', strokeWidth: { hovered: '2bw' }`,
      `transform: 'none', transformOrigin: { open: 'top' }`,
      `border: true, borderRadius: { round: '1r' }`,
      `overflow: 'hidden', overflowWrap: { compact: 'anywhere' }`,
      `color: '#a', colorScheme: { dark: 'dark' }`,
    ].map((styles) => ({
      code: `import { tasty } from '@tastyle/react';
        tasty({ styles: { ${styles} } });`,
      errors: [{ messageId: 'missingDefaultState' as const }],
    })),
    // No shorthand of it is here.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          padding: '1x',
          backgroundColor: { _: null, hovered: '#blue' },
          Title: { fill: '#white' },
        } });
      `,
      errors: [{ messageId: 'emptyDefaultState' }],
    },
    // With a recipe too, `undefined` does nothing, and a recipe of the root
    // gives nothing to a sub-element.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          recipe: 'input',
          border: { _: undefined, invalid: '#danger' },
          Icon: { color: { invalid: '#danger' } },
        } });
      `,
      errors: [
        { messageId: 'emptyDefaultState' },
        { messageId: 'missingDefaultState' },
      ],
    },
    // No variant sets this style.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: { border: { 'type=primary': '#clear' } },
          variants: { primary: { fill: '#white', Icon: { border: true } } },
        });
      `,
      errors: [{ messageId: 'missingDefaultState' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: { Icon: { border: { 'type=primary': '#clear' } } },
          variants: { primary: { border: true, Title: { border: true } } },
        });
      `,
      errors: [{ messageId: 'missingDefaultState' }],
    },
    // State map with neither '_' default nor '__' floor
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            'hovered': '#blue',
            'pressed': '#red',
          },
        }});
      `,
      errors: [{ messageId: 'missingDefaultState' }],
    },
  ],
});

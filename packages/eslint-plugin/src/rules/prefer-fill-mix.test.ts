import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './prefer-fill-mix.js';

function style(value: string, property = 'fill') {
  return {
    code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${property}: '${value}' } });
      `,
  };
}

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

/** A comma mix fixed to `fixed`, the same color. */
function commaMix(value: string, fixed: string, property = 'fill') {
  return {
    ...style(value, property),
    output: style(fixed, property).code,
    errors: [
      {
        messageId: 'twoColors' as const,
        data: { property, suggestion: fixed },
      },
    ],
  };
}

/** A comma mix that was see-through, with the two colors to choose from. */
function translucentMix(value: string, part: string, layer: string) {
  const mix = `color-mix(in srgb, ${value})`;

  return {
    ...style(value),
    errors: [
      {
        messageId: 'translucentCommaMix' as const,
        data: { property: 'fill', part, suggestion: layer, mix },
        suggestions: [layer, mix].map((color) => ({
          messageId: 'useColor' as const,
          data: { suggestion: color },
          output: style(color).code,
        })),
      },
    ],
  };
}

/** A value that has no rewrite. */
function manual(
  value: string,
  messageId: 'twoColorsManual' | 'commaMixManual',
  property = 'fill',
) {
  return {
    ...style(value, property),
    errors: [{ messageId, data: { property } }],
  };
}

tester.run('prefer-fill-mix', rule, {
  valid: [
    style('#surface'),
    style('#surface+#dark.04'),
    style('#surface.5+#accent.1+#dark.$hover'),
    style('color-mix(in srgb, #dark 4%, #surface)'),
    style('($accent, #surface)'),
    style('light-dark(#surface, #dark)'),
    style('#surface', 'backgroundColor'),
    // Other properties keep their own meaning for two colors.
    style('#surface #dark.04', 'color'),
    style('#surface, #dark 4%', 'color'),
    style('1bw #border #dark', 'border'),
  ],
  invalid: [
    // Two space-separated colors: a `+` where the space was.
    {
      ...style('#surface #dark.04'),
      output: style('#surface+#dark.04').code,
      errors: [
        {
          messageId: 'twoColors',
          data: { property: 'fill', suggestion: '#surface+#dark.04' },
        },
      ],
    },
    {
      ...style('#surface #dark.100'),
      output: style('#surface+#dark.100').code,
      errors: [{ messageId: 'twoColors' }],
    },
    {
      ...style('#surface #dark.$hover'),
      output: style('#surface+#dark.$hover').code,
      errors: [{ messageId: 'twoColors' }],
    },
    {
      ...style('#surface.5 #dark.04'),
      output: style('#surface.5+#dark.04').code,
      errors: [{ messageId: 'twoColors' }],
    },
    {
      ...style('#surface+#accent.1 #dark.04'),
      output: style('#surface+#accent.1+#dark.04').code,
      errors: [{ messageId: 'twoColors' }],
    },
    {
      ...style('#surface #clear'),
      output: style('#surface').code,
      errors: [{ messageId: 'twoColors' }],
    },
    {
      ...style('#surface transparent'),
      output: style('#surface').code,
      errors: [{ messageId: 'twoColors' }],
    },
    {
      ...style('#surface #dark.0'),
      output: style('#surface').code,
      errors: [{ messageId: 'twoColors' }],
    },
    {
      // A base a compound cannot take is mixed in `color-mix()` itself.
      ...style('rgb(250 250 250) #dark.04'),
      output: style('color-mix(in srgb, #dark 4%, rgb(250 250 250))').code,
      errors: [{ messageId: 'twoColors' }],
    },
    {
      ...style('currentColor #dark.04'),
      output: style('color-mix(in srgb, #dark 4%, currentColor)').code,
      errors: [{ messageId: 'twoColors' }],
    },
    {
      ...style('#surface #dark.04', 'backgroundColor'),
      output: style('#surface+#dark.04', 'backgroundColor').code,
      errors: [
        {
          messageId: 'twoColors',
          data: {
            property: 'backgroundColor',
            suggestion: '#surface+#dark.04',
          },
        },
      ],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: \`#surface #dark.04\` } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: \`#surface+#dark.04\` } });
      `,
      errors: [{ messageId: 'twoColors' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        const Card = tasty({ styleProps: ['fill'], styles: { fill: '#surface' } });
        const card = <Card fill="#surface #dark.04" />;
      `,
      filename: 'component.tsx',
      languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
      output: `
        import { tasty } from '@tastyle/react';
        const Card = tasty({ styleProps: ['fill'], styles: { fill: '#surface' } });
        const card = <Card fill="#surface+#dark.04" />;
      `,
      errors: [{ messageId: 'twoColors' }],
    },
    // Whether these overlays are opaque is not written on them: report only.
    manual('#surface #primary-accent-surface', 'twoColorsManual'),
    manual('#surface rgb(0 0 0 / .1)', 'twoColorsManual'),
    manual('#surface $overlay-color', 'twoColorsManual', 'backgroundColor'),
    // Three colors, a slash and `!important` have no rewrite.
    manual('#surface #dark.04 #accent.1', 'twoColorsManual'),
    manual('#surface / #dark.04', 'twoColorsManual'),
    manual('#surface #dark.04 !important', 'twoColorsManual'),
    {
      // Every state of a map.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: {
            fill: { '': '#surface #clear', hovered: '#surface #dark.04' },
          },
        });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: {
            fill: { '': '#surface', hovered: '#surface+#dark.04' },
          },
        });
      `,
      errors: [{ messageId: 'twoColors' }, { messageId: 'twoColors' }],
    },

    // A comma mix of a token weighted by a percentage: a compound.
    commaMix('#dark 4%, #surface', '#surface+#dark.04'),
    commaMix('#surface, #dark 4%', '#surface+#dark.04'),
    commaMix('#dark 30%, #surface', '#surface+#dark.3'),
    commaMix('#dark +4%, #surface', '#surface+#dark.04'),
    commaMix('#dark 4.5%, #surface.5', '#surface.5+#dark.045'),
    commaMix('#accent 10%, #surface+#dark.04', '#surface+#dark.04+#accent.1'),
    commaMix('#dark 4%, #surface', '#surface+#dark.04', 'backgroundColor'),
    commaMix('#dark ($hover * 100%), #surface', '#surface+#dark.$hover'),
    // A weight of nothing or everything leaves one color.
    commaMix('#dark 0%, #surface', '#surface'),
    commaMix('#dark 100%, #surface', '#dark'),

    // Any other mix: the same parts in `color-mix()` itself.
    commaMix(
      '#dark $hover-weight, #surface',
      'color-mix(in srgb, #dark $hover-weight, #surface)',
    ),
    commaMix('#dark, #surface', 'color-mix(in srgb, #dark, #surface)'),
    commaMix('$a, var(--b) 4%', 'color-mix(in srgb, $a, var(--b) 4%)'),
    commaMix(
      '#dark.5 20%, #surface',
      'color-mix(in srgb, #dark.5 20%, #surface)',
    ),
    commaMix(
      '#dark 30%, #surface 70%',
      'color-mix(in srgb, #dark 30%, #surface 70%)',
    ),
    commaMix(
      'rgb(0 0 0) 4%, #surface',
      'color-mix(in srgb, rgb(0 0 0) 4%, #surface)',
    ),
    // A compound would leave the transparent layer out; the mix doesn't.
    commaMix(
      '#clear 10%, #surface',
      'color-mix(in srgb, #clear 10%, #surface)',
    ),
    {
      code: `
        import { tasty } from '@tastyle/react';
        const Card = tasty({ styleProps: ['fill'], styles: { fill: '#surface' } });
        const card = <Card fill="#dark 4%, #surface" />;
      `,
      filename: 'component.tsx',
      languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
      output: `
        import { tasty } from '@tastyle/react';
        const Card = tasty({ styleProps: ['fill'], styles: { fill: '#surface' } });
        const card = <Card fill="#surface+#dark.04" />;
      `,
      errors: [{ messageId: 'twoColors' }],
    },
    // `color-mix()` takes two parts, each of one color.
    manual('#a 10%, #b, #c', 'commaMixManual'),
    manual('#a #b, #c', 'commaMixManual'),
    manual('#dark 4%, #surface / #a', 'commaMixManual'),
    manual('#dark 4%, #surface !important', 'commaMixManual'),
    manual('#dark.04 !important, #surface', 'commaMixManual'),
    manual('url(/a.png), #surface', 'commaMixManual'),
    manual('1x, 2x', 'commaMixManual', 'backgroundColor'),
    {
      // A component of the app that takes style props, whatever it is made with.
      code: `
        import { Panel } from './panel';
        const panel = <Panel fill="#surface #dark.04" />;
      `,
      filename: 'component.tsx',
      languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
      output: `
        import { Panel } from './panel';
        const panel = <Panel fill="#surface+#dark.04" />;
      `,
      errors: [{ messageId: 'twoColors' }],
    },
    {
      // The steps of each kind of keyframes.
      code: `
        import { configure, tasty, useKeyframes } from '@tastyle/react';
        tasty({ styles: { '@keyframes': { a: { to: { fill: '#surface #dark.04' } } } } });
        configure({ keyframes: { a: { to: { fill: '#surface #dark.04' } } } });
        useKeyframes({ to: { fill: '#surface #dark.04' } });
        useKeyframes(() => ({ to: { fill: '#surface #dark.04' } }), []);
      `,
      output: `
        import { configure, tasty, useKeyframes } from '@tastyle/react';
        tasty({ styles: { '@keyframes': { a: { to: { fill: '#surface+#dark.04' } } } } });
        configure({ keyframes: { a: { to: { fill: '#surface+#dark.04' } } } });
        useKeyframes({ to: { fill: '#surface+#dark.04' } });
        useKeyframes(() => ({ to: { fill: '#surface+#dark.04' } }), []);
      `,
      errors: Array.from({ length: 4 }, () => ({
        messageId: 'twoColors' as const,
      })),
    },
    {
      // The styles that `configure()` takes, and those of a call that renders.
      code: `
        import { computeStyles, configure, renderStyles } from '@tastyle/react';
        configure({
          tokens: { '#dark': '#surface #dark.04' },
          recipes: { card: { fill: '#surface #dark.04' } },
          globalStyles: { body: { fill: '#surface #dark.04' } },
        });
        computeStyles({ fill: '#surface #dark.04' });
        renderStyles({ fill: '#surface #dark.04' }, '.card');
      `,
      output: `
        import { computeStyles, configure, renderStyles } from '@tastyle/react';
        configure({
          tokens: { '#dark': '#surface #dark.04' },
          recipes: { card: { fill: '#surface+#dark.04' } },
          globalStyles: { body: { fill: '#surface+#dark.04' } },
        });
        computeStyles({ fill: '#surface+#dark.04' });
        renderStyles({ fill: '#surface+#dark.04' }, '.card');
      `,
      errors: [
        { messageId: 'twoColors' },
        { messageId: 'twoColors' },
        { messageId: 'twoColors' },
        { messageId: 'twoColors' },
      ],
    },

    // A faded part without a weight: both colors it can stand for are suggested,
    // and neither is a fix.
    translucentMix('#dark.04, #surface', '#dark.04', '#surface+#dark.04'),
    translucentMix('#surface, #dark.$h', '#dark.$h', '#surface+#dark.$h'),
    translucentMix(
      '#dark.04, rgb(250 250 250)',
      '#dark.04',
      'color-mix(in srgb, #dark 4%, rgb(250 250 250))',
    ),
    translucentMix('#surface, #clear', '#clear', '#surface'),
  ],
});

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
        messageId: 'useOneColor' as const,
        data: { property, value, suggestion: fixed },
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
        data: { property: 'fill', value, part, suggestion: layer, mix },
        suggestions: [layer, mix].map((color) => ({
          messageId: 'useColor' as const,
          data: { suggestion: color },
          output: style(color).code,
        })),
      },
    ],
  };
}

// What Tasty says about two colors, and about two with a comma between them.
const LAYER =
  'To paint the second color over the first, join them with a plus and give the second an opacity: "#surface+#dark.04".';
const MIX =
  'Write "#dark 4%, #surface" as "#surface+#dark.04", and any other mix as "color-mix(in srgb, #dark $weight, #surface)".';

/** A value that has no rewrite. */
function manual(value: string, advice: string, property = 'fill') {
  return {
    ...style(value, property),
    errors: [
      {
        messageId: 'tastyWarning' as const,
        data: {
          warning: `${property}="${value}" is ignored: a background is one color. ${advice}`,
        },
      },
    ],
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
    // Other rules report an image, a compound with spaces and `!important`.
    style('url(/a.png), #surface'),
    style('#surface + #dark.04'),
    style('#surface #dark.04 !important'),
  ],
  invalid: [
    // Two space-separated colors: a `+` where the space was.
    {
      ...style('#surface #dark.04'),
      output: style('#surface+#dark.04').code,
      errors: [
        {
          messageId: 'useOneColor',
          data: {
            property: 'fill',
            value: '#surface #dark.04',
            suggestion: '#surface+#dark.04',
          },
        },
      ],
    },
    {
      ...style('#surface #dark.100'),
      output: style('#surface+#dark.100').code,
      errors: [{ messageId: 'useOneColor' }],
    },
    {
      ...style('#surface #dark.$hover'),
      output: style('#surface+#dark.$hover').code,
      errors: [{ messageId: 'useOneColor' }],
    },
    {
      ...style('#surface.5 #dark.04'),
      output: style('#surface.5+#dark.04').code,
      errors: [{ messageId: 'useOneColor' }],
    },
    {
      ...style('#surface+#accent.1 #dark.04'),
      output: style('#surface+#accent.1+#dark.04').code,
      errors: [{ messageId: 'useOneColor' }],
    },
    {
      ...style('#surface #clear'),
      output: style('#surface').code,
      errors: [{ messageId: 'useOneColor' }],
    },
    {
      ...style('#surface transparent'),
      output: style('#surface').code,
      errors: [{ messageId: 'useOneColor' }],
    },
    {
      ...style('#surface #dark.0'),
      output: style('#surface').code,
      errors: [{ messageId: 'useOneColor' }],
    },
    {
      // A base a compound cannot take is mixed in `color-mix()` itself.
      ...style('rgb(250 250 250) #dark.04'),
      output: style('color-mix(in srgb, #dark 4%, rgb(250 250 250))').code,
      errors: [{ messageId: 'useOneColor' }],
    },
    {
      ...style('currentColor #dark.04'),
      output: style('color-mix(in srgb, #dark 4%, currentColor)').code,
      errors: [{ messageId: 'useOneColor' }],
    },
    {
      ...style('#surface #dark.04', 'backgroundColor'),
      output: style('#surface+#dark.04', 'backgroundColor').code,
      errors: [
        {
          messageId: 'useOneColor',
          data: {
            property: 'backgroundColor',
            value: '#surface #dark.04',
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
      errors: [{ messageId: 'useOneColor' }],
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
      errors: [{ messageId: 'useOneColor' }],
    },
    // Whether these overlays are opaque is not written on them: report only.
    manual('#surface #primary-accent-surface', LAYER),
    manual('#surface rgb(0 0 0 / .1)', LAYER),
    manual('#surface $overlay-color', LAYER, 'backgroundColor'),
    // Three colors and a slash have no rewrite.
    manual('#surface #dark.04 #accent.1', LAYER),
    manual('#surface / #dark.04', LAYER),
    {
      // Every state of a map.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: {
            fill: { _: '#surface #clear', hovered: '#surface #dark.04' },
          },
        });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: {
            fill: { _: '#surface', hovered: '#surface+#dark.04' },
          },
        });
      `,
      errors: [{ messageId: 'useOneColor' }, { messageId: 'useOneColor' }],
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
    commaMix('#dark ($2xl * 100%), #surface', '#surface+#dark.$2xl'),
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
      errors: [{ messageId: 'useOneColor' }],
    },
    // `color-mix()` takes two parts, each of one color.
    manual('#a 10%, #b, #c', MIX),
    manual('#a #b, #c', MIX),
    manual('#dark 4%, #surface / #a', MIX),
    manual('#surface, url(/a.png)', MIX),
    manual('1x, 2x', MIX, 'backgroundColor'),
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
      errors: [{ messageId: 'useOneColor' }],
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
        messageId: 'useOneColor' as const,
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
        { messageId: 'useOneColor' },
        { messageId: 'useOneColor' },
        { messageId: 'useOneColor' },
        { messageId: 'useOneColor' },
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

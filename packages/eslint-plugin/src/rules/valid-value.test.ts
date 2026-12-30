import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './valid-value.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

const jsx = { parserOptions: { ecmaFeatures: { jsx: true } } };

tester.run('valid-value', rule, {
  valid: [
    // A prop with the name of a style can be another prop.
    {
      code: `
        import { Image, Panel, Table } from './parts';
        const view = [
          <Image alt="" />,
          <Panel content={isEmpty ? '' : text} />,
          <Tooltip content="Hello" />,
          <Table columns={{ name: undefined, size: '' }} />,
          <Slide transition={0.2} />,
        ];
      `,
      languageOptions: jsx,
    },
    // A style in `styles` of the config has a handler of the project.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { border: 'thick', opacity: '#red half', transition: 'inherit' } });
      `,
      filename: 'test/fixtures/own-styles/component.ts',
    },
    // `valid-custom-unit` reports a unit.
    `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { padding: '2gu', width: '2X', opacity: '3cols' } });
      `,
    // `require-default-state` reports a default state without a value.
    ...['undefined', 'null'].map(
      (value) => `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { _: ${value}, ':hover': '#red' } } });
      `,
    ),
    ...[
      "flexBasis: 'content'",
      "align: 'safe center'",
      "fontStyle: 'oblique 10deg'",
      "'@fontFace': { Brand: { src: 'url(/a.woff2)', fontWeight: '400 700' } }",
      "flex: '1 1 content'",
      'padding: 2',
      'top: -2',
    ].map(
      (style) => `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${style} } });
      `,
    ),
    // One value of a color token, in any form.
    ...[
      '#red.5',
      '#surface+#dark.04',
      '(#brand, #surface+#dark.04)',
      '$x-color',
      'light-dark(#dark, #light)',
      'okhsl(280 80% 50%)',
      'color-mix(in oklab, #dark 4%, white)',
      'transparent',
      'inherit',
    ].map((value) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { '#brand': '${value}', color: '${value}' } });
      `,
    })),
    // `$name` can hold anything.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { '$stops': '#red 4%, #blue 10%' } });
      `,
    },
    // `dock` is a valid inset modifier and is what
    // prefer-directional-shorthand auto-fixes to, so it must not be reported.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { inset: '0 bottom dock' } });
      `,
    },
    // corner modifiers on radius, likewise
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { radius: '1r top-right' } });
      `,
    },
    // Color properties with valid color tokens
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '#purple.5' } });
      `,
    },
    // `valid-color-token` reports the wrong opacity of a token.
    ...['fill', '#brand', 'padding'].map((property) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { '${property}': '#purple.5.5' } });
      `,
    })),
    // svgFill takes colors like fill, plus the SVG paint values. So does stroke.
    ...[
      '#purple.10',
      '#current',
      '(#primary, #secondary)',
      '$icon-color',
      'none',
      'context-fill',
      'context-stroke',
      'light-dark(#dark, #light)',
      'url(#gradient)',
      // A url() paint can have a fallback.
      'url(#gradient) none',
      'url(#gradient) currentColor',
      'url(#gradient) #fff',
      'url(#gradient) #purple',
      'url(#gradient) #purple.5',
      'url(#gradient) #current',
      'url(#gradient) $icon-color',
    ].flatMap((value) =>
      ['svgFill', 'stroke'].map((property) => ({
        code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${property}: '${value}' } });
      `,
      })),
    ),
    // CSS says how many colors each of its properties takes.
    ...[
      ['caretColor', 'auto'],
      ['caretColor', '-webkit-link'],
      ['accentColor', '#purple.5'],
      ['outlineColor', '$accent'],
      ['borderColor', '#dark #purple.5 currentColor transparent'],
      ['borderInlineColor', '#dark #purple'],
      ['scrollbarColor', '#dark #purple'],
      ['columnRuleColor', '#dark, #purple'],
      ['willChange', '##purple'],
    ].map(([property, value]) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${property}: '${value}' } });
      `,
    })),
    // Padding with directional mods
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { padding: '2x top bottom' } });
      `,
    },
    // Border with color + direction + style mod
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { border: '1bw solid #red top' } });
      `,
    },
    // Width with min/max mod
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { width: 'min 200px' } });
      `,
    },
    // Height with max mod
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { height: 'max 100vh' } });
      `,
    },
    // Display with keyword mod
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { display: 'flex' } });
      `,
    },
    // Flow with valid mods
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { flow: 'column wrap' } });
      `,
    },
    // Flow with wrap-reverse, which prefer-shorthand-property suggests for flexWrap
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { flow: 'row wrap-reverse' } });
      `,
    },
    // Gap (value only, no mods needed)
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { gap: '2x' } });
      `,
    },
    // Opacity (value only)
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { opacity: '0.5' } });
      `,
    },
    // Radius with a shape
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { radius: 'round' } });
      `,
    },
    // Radius with directional mod
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { radius: '1r top-left bottom-right' } });
      `,
    },
    // Outline with color and style
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { outline: '2px solid #purple' } });
      `,
    },
    // Shadow with color
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { shadow: '0 2px 4px #dark.2' } });
      `,
    },
    // Passthrough properties accept anything
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { cursor: 'pointer' } });
      `,
    },
    // State map values
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { _: '#white', ':hover': '#purple.1' } } });
      `,
    },
    // A state can take the value that the styles below have for it, or remove
    // it. Without these styles in view, both can be right.
    ...["'@inherit'", 'null'].flatMap((value) =>
      [
        `tasty(Base, { styles: { fill: { ':hover': ${value} } } });`,
        `tasty({ styles: {}, variants: { a: { fill: { ':hover': ${value} } } } });`,
        `tasty({ styles: { recipe: 'card', fill: { ':hover': ${value} } } });`,
        `tasty({ styles: { ...CARD, fill: { ':hover': ${value} } } });`,
        `tasty({ styles: { fill: { ...FILLS, ':hover': ${value} } } });`,
        `const CARD: Styles = { fill: { ':hover': ${value} } };`,
      ].map((code) => `import { tasty } from '@tastyle/react'; ${code}`),
    ),
    // A key of the spread has a value again.
    `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { ...FILLS, ':hover': undefined } } });
      `,
    // A condition can give no value, and so can a style.
    `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { ':hover': isOn ? '#red' : undefined }, color: undefined } });
      `,
    // `no-important` reports it, and removes it.
    `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '#red !important' } });
      `,
    // Two colors of a background: `prefer-fill-mix` reports these.
    ...['#red #blue.5', '#red, #blue'].map(
      (value) => `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '${value}' } });
      `,
    ),
    // Sub-elements are skipped (uppercase keys)
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { Input: { fill: '#white' } } });
      `,
    },
    // Token definitions are skipped (# keys)
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { '#accent': 'rgb(100, 200, 50)' } });
      `,
    },
    // Custom property definitions are skipped ($ keys)
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { '$spacing': '8px' } });
      `,
    },
    // CSS functions are valid values
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: 'rgb(255, 0, 0)' } });
      `,
    },
    // In any letter case, as in CSS
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: 'RGB(255 0 0)', transform: 'translatex(1x)', width: 'Calc(100% - 2x)' } });
      `,
    },
    // Fade with directional mods
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fade: 'top bottom' } });
      `,
    },
    // Fade accepts color tokens
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fade: '#tabs-fade-left' } });
      `,
    },
    // Functions that not every browser has yet
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: {
            fill: 'if(style(--on: 1): #accent; else: #surface)',
            '#own': 'if(media(print): #dark; else: #surface)',
            width: 'calc(1x * sibling-index() / sibling-count())',
            rotate: 'random(1deg, 5deg)',
            opacity: 'progress(1rem, 0rem, 2rem)',
            clipPath: 'shape(from 0 0, line to 100% 100%)',
            cornerShape: 'superellipse(2)',
          },
        });
      `,
    },
    // calc-size() is a valid CSS function
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { height: 'calc-size(auto, size)' } });
      `,
    },
    // Inset with directional mods
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { inset: '0 top left' } });
      `,
    },
    // Color with custom property
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '$bg-color' } });
      `,
    },
    // Overflow with known mod
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { overflow: 'hidden' } });
      `,
    },
    // Position with known mod
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { position: 'absolute' } });
      `,
    },
    // CSS system colors are colors wherever a color is,
    // matched case-insensitively — forced-colors styles are written in them.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: {
            border: '1bw Highlight',
            outline: '1ow Highlight',
            fill: 'Canvas',
            color: 'CanvasText',
          },
        });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({
          styles: {
            border: '2bw dashed buttonborder top',
            blockBorder: '1bw GrayText start',
            shadow: 'inset 0 0 0 1bw AccentColor',
            caretColor: 'FieldText',
            fill: { _: '#white', '@media(forced-colors: active)': 'Field' },
          },
        });
      `,
    },
    // CSS named colors are colors too; no-raw-color-values is what nudges
    // them toward tokens.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: 'red', border: '1bw solid RebeccaPurple' } });
      `,
    },
    // Every display keyword, including the two-value syntax.
    ...[
      'grid-lanes',
      'inline-grid-lanes',
      'flow-root',
      'inline-table',
      'table-caption',
      'table-header-group',
      'ruby',
      'ruby-text',
      'block flex',
      'inline grid',
      'block flow-root',
      'list-item block',
      'inline flow list-item',
      'TABLE-CAPTION',
    ].map((value) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { display: '${value}' } });
      `,
    })),
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { display: { _: 'grid', '@supports(display: grid-lanes)': 'grid-lanes' } } });
      `,
    },
    // `-webkit-line-clamp` still needs the old boxes. The others are for old
    // versions of Safari.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { display: { _: 'block', clamped: '-webkit-box' } } });
        tasty({ styles: { display: '-webkit-inline-box', position: '-webkit-sticky' } });
        tasty({ styles: { display: '-webkit-flex' } });
      `,
    },
    // <ratio> allows optional whitespace around the slash.
    ...['16/10', '16 / 10', '1.5/1', '4/3', '1'].map((value) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { aspectRatio: '${value}' } });
      `,
    })),
  ],
  invalid: [
    {
      code: `
        import { tasty } from '@tastyle/react';
        const Box = tasty({ styleProps: ['margin'] });
        const view = <Box margin="" />;
      `,
      languageOptions: jsx,
      errors: [{ messageId: 'emptyString' }],
    },
    // What Tasty itself says.
    ...[
      [
        'padding',
        '2x topp',
        `padding="2x topp": this style doesn't know "topp". Its words are "top", "right", "bottom", "left".`,
      ],
      [
        'padding',
        '1x / 2x',
        'padding="1x / 2x": this style reads no slash. Write a space instead.',
      ],
      [
        'padding',
        '1x 2x 3x 4x 5x',
        'padding="1x 2x 3x 4x 5x": takes at most 4 values. The extra values are ignored.',
      ],
      [
        'gap',
        '2x foo',
        `gap="2x foo": this style doesn't know "foo". Write the space between rows, then between columns: "2x 1x".`,
      ],
      [
        'width',
        'medium 200px',
        `width="medium 200px": this style doesn't know "medium". Its words are "min", "max", "fixed".`,
      ],
      [
        'radius',
        '1r round',
        'radius="1r round": write "round" without a value.',
      ],
      [
        'color',
        '#red #blue.5',
        '"#red #blue.5": only the first color is used here. To paint a color over another one, join them with a plus: "#surface+#dark.04".',
      ],
      [
        'fill',
        'url(/a.png)',
        'fill="url(/a.png)" is ignored: a background is one color. Write an image in the `image` style.',
      ],
      [
        'content',
        '',
        `"content" has an empty string, which is no value. For an empty box, write content: '""'.`,
      ],
      [
        'fill',
        '@inherit',
        `"fill" has the value '@inherit'. It works only for a state in a state map. Tasty ignores the style.`,
      ],
    ].map(([property, value, warning]) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${property}: ${JSON.stringify(value)} } });
      `,
      errors: [{ messageId: 'tastyWarning' as const, data: { warning } }],
    })),
    // One mistake, one report: also for what lint alone would report, and for a
    // word that is there twice.
    ...(
      [
        ['padding', '1x foo bar(1x)', 'tastyWarning'],
        ['order', 'foo 1 foo', 'unexpectedMod'],
        ['overflow', 'foo foo', 'invalidMod'],
        ['opacity', '#red #red', 'unexpectedColor'],
      ] as const
    ).map(([property, value, messageId]) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${property}: '${value}' } });
      `,
      errors: [{ messageId }],
    })),
    // A style for one color keeps the first one and drops the rest.
    ...['svgFill', 'color', '#brand'].flatMap((property) =>
      [
        'none #red',
        '#red #blue.5',
        '#red + #blue.5',
        '#red, #blue',
        '#purple 4%',
        'white+#dark.04',
        '(#a.5, #b)',
        '#dark/50',
        'light-dark(#dark/50, #b)',
      ].map((value) => ({
        code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { '${property}': { _: '#red', hovered: '${value}' } } });
      `,
        errors: [{ messageId: 'tastyWarning' as const }],
      })),
    ),
    // A color where the style takes none.
    ...[
      ['padding', 'okhsl(280 80% 50%)'],
      ['padding', '#red'],
      ['padding', '2x Highlight'],
      ['gap', '#red'],
      ['border', '1bw sollid #red'],
    ].map(([property, value]) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${property}: '${value}' } });
      `,
      errors: [{ messageId: 'tastyWarning' as const }],
    })),
    // An empty string is the same as `false`.
    ...['padding', '$x', '#x', 'preset'].map((property) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { '${property}': { ':hover': ' ' } } });
      `,
      errors: [{ messageId: 'emptyString' as const, data: { property } }],
    })),
    // Nothing is below the styles of a component without a base, so a state
    // has nothing to take or remove.
    ...[
      `tasty({ styles: { fill: { ':hover': VALUE } } });`,
      `tasty({ styles: { Title: { fill: { ':hover': VALUE } } } });`,
      `useStyles({ fill: { ':hover': VALUE } });`,
      `configure({ globalStyles: { body: { fill: { ':hover': VALUE } } } });`,
    ].flatMap((code) => {
      const withValue = (value: string) => `
        import { configure, tasty, useStyles } from '@tastyle/react';
        ${code.replace('VALUE', value)}
      `;
      return [
        {
          code: withValue(`'@inherit'`),
          errors: [
            {
              messageId: 'tastyWarning' as const,
              data: {
                warning: `The state ":hover" of "fill" has the value '@inherit', but the parent has no such state. Tasty ignores it.`,
              },
            },
          ],
        },
        {
          code: withValue('null'),
          errors: [
            {
              messageId: 'nullState' as const,
              data: { property: 'fill', state: ':hover' },
            },
          ],
        },
      ];
    }),
    // This one does nothing, whatever is below.
    ...[':hover', '_'].map((state) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty(Base, { styles: { fill: { '${state}': undefined } } });
      `,
      errors: [
        {
          messageId: 'undefinedState' as const,
          data: { property: 'fill', state },
        },
      ],
    })),
    // Tasty reads numbers too.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 0.2, scrollbar: { _: 'thin', ':hover': -1 } } });
      `,
      errors: [{ messageId: 'tastyWarning' }, { messageId: 'tastyWarning' }],
    },
    // Tasty warns about these in the browser, and lint says the same.
    ...['okhsl(280 80 52)', 'okhst(280 80%)'].map((value) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '${value}' } });
      `,
      errors: [{ messageId: 'tastyWarning' as const }],
    })),
    // The first warning is the one that Tasty prints.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { scrollbar: '2x top' } });
      `,
      errors: [{ message: /doesn't know "top"/ }],
    },
    // Styles under a selector are styles, although the key is wrong.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          '&:hover': { padding: '2x topp', fill: { ':active': '' } },
          '.item': { margin: '' },
        } });
      `,
      errors: [
        { messageId: 'tastyWarning' },
        { messageId: 'emptyString', data: { property: 'fill' } },
        { messageId: 'emptyString', data: { property: 'margin' } },
      ],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { cursor: 'a)', gridColumns: 'a] 1fr', position: '-sticky' } });
      `,
      errors: [
        { messageId: 'unbalancedParens' },
        { messageId: 'unbalancedParens' },
        { messageId: 'invalidMod' },
      ],
    },
    ...[
      ['fontFamily', "Bob's Font"],
      ['gridAreas', '"a b'],
      ['$quote', "it's"],
    ].map(([property, value]) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${property}: ${JSON.stringify(value)} } });
      `,
      errors: [
        {
          messageId: 'tastyWarning' as const,
          data: {
            warning: `"${value}" is ignored: a quote is not closed on its line.`,
          },
        },
      ],
    })),
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: 'rgb(255, 0, 0' } });
      `,
      errors: [
        {
          messageId: 'tastyWarning',
          data: {
            warning: '"rgb(255, 0, 0" is ignored: a ")" is missing.',
          },
        },
      ],
    },
    // Styles that Tasty passes on to CSS as they are.
    ...[
      ['display', 'block flexbox'],
      ['display', '-webkit-flexbox'],
      ['flow', 'columns'],
    ].map(([property, value]) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${property}: { _: '${value}' } } });
      `,
      errors: [{ messageId: 'invalidMod' as const }],
    })),
    ...[
      ['fill', 'purle'],
      ['color', 'purle'],
      ['svgFill', 'purle'],
      ['svgFill', 'context-fil'],
      // The SVG paint keywords are not background values.
      ['fill', 'context-fill'],
      // Deprecated system colors are not recognized.
      ['fill', 'ButtonHighlight'],
    ].map(([property, value]) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${property}: { _: '${value}' } } });
      `,
      errors: [
        {
          messageId: 'tastyWarning' as const,
          data: {
            warning: `${property}="${value}": "${value}" is no color. A color token has a "#": "#${value}".`,
          },
        },
      ],
    })),
    // The CSS properties for a color.
    ...[
      [
        'caretColor',
        '##purple',
        '"--purple-color" is the name of a property. For its value, write "#purple".',
      ],
      [
        'caretColor',
        '#dark #purple',
        'this style takes one color. To paint a color over another one, join them with a plus: "#surface+#dark.04".',
      ],
      ['outlineColor', '#dark 4%', 'this style doesn\'t take "4%".'],
      ['stroke', 'url(#gradient), red', 'this style reads no comma.'],
      ['borderColor', '#a #b #c #d #e', 'this style takes at most 4 colors.'],
      ['borderColor', '#dark 4%', 'this style doesn\'t take "4%".'],
      [
        'accentColor',
        'purle',
        '"purle" is no color. A color token has a "#": "#purle".',
      ],
    ].map(([property, value, problem]) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${property}: '${value}' } });
      `,
      errors: [
        {
          messageId: 'tastyWarning' as const,
          data: { warning: `${property}="${value}": ${problem}` },
        },
      ],
    })),
    // What Tasty warns about in styles that take any other word.
    ...[
      ['content', 'Hello'],
      ['hide', '@mobile'],
      ['image', 'url(/a.png) center'],
      ['justify', 'between'],
      ['fontSize', '10'],
      ['fontSize', '14px / 20px'],
      ['fontWeight', '700 italic'],
      ['align', 'start end'],
      ['justifyContent', 'center, start'],
      ['outline', 'hidden'],
      ['gridColumns', '1fr / 2fr'],
      ['scrollbar', 'thin auto'],
      ['$transition', '300ms ease-out'],
      ["'#brand'", 'calc(1px)'],
      ['fill', 'okhsl($hue 80% 50%)'],
      ['fill', 'rgb(#dark / .5)'],
    ].map(([property, value]) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${property}: '${value}' } });
      `,
      errors: [{ messageId: 'tastyWarning' as const }],
    })),
    // Only two numbers make a ratio, and only `aspectRatio` takes one.
    ...[
      ['aspectRatio', '16/x'],
      ['aspectRatio', '16/10/2'],
      ['aspectRatio', '-16/10'],
      ['opacity', '1/2'],
      ['zIndex', '1/2'],
      ['flex', '1/2'],
      ['opacity', 'half'],
    ].map(([property, value]) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${property}: '${value}' } });
      `,
      errors: [{ messageId: 'unexpectedMod' as const }],
    })),
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { opacity: '#red' } });
      `,
      errors: [
        {
          messageId: 'unexpectedColor',
          data: { property: 'opacity', color: '#red' },
        },
      ],
    },
    ...['svgFill', 'stroke'].map((property) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${property}: 'url(#gradient) none red' } });
      `,
      errors: [
        {
          messageId: 'multiplePaints' as const,
          data: { property, value: 'url(#gradient) none red' },
        },
      ],
    })),
  ],
});

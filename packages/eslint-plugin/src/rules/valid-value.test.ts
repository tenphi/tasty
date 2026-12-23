import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './valid-value.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

tester.run('valid-value', rule, {
  valid: [
    // `dock` is a valid inset modifier (tasty >= 2.10) and is what
    // prefer-directional-shorthand auto-fixes to, so it must not be reported.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { inset: '0 bottom dock' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { inset: 'dock' } });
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
    // svgFill takes colors like fill, plus the SVG paint values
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
      // A url() paint's fallback is plain CSS.
      'url(#gradient) none',
      'url(#gradient) currentColor',
      'url(#gradient) #fff',
      'url(#gradient) $icon-color',
    ].map((value) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { svgFill: '${value}' } });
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
    // Radius with shape mod
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { radius: '1r round' } });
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
        tasty({ styles: { fill: { '': '#white', ':hover': '#purple.1' } } });
      `,
    },
    // @inherit merge directive is valid for any property
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { '': '#white', isPressed: '@inherit' } } });
      `,
    },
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
    // `longhand` output modifier — accepted by every box property
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { padding: '2x longhand' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { margin: '2x longhand' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { inset: '0 longhand' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { border: '1bw longhand' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { radius: '$group-radius longhand' } });
      `,
    },
    // CSS system colors are colors wherever a color is (tasty >= 3.12),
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
            fill: { '': '#white', '@media(forced-colors: active)': 'Field' },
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
    ].map((value) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { display: '${value}' } });
      `,
    })),
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { display: { '': 'grid', '@supports(display: grid-lanes)': 'grid-lanes' } } });
      `,
    },
    // The legacy box keywords `-webkit-line-clamp` still needs.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { display: { '': 'block', clamped: '-webkit-box' } } });
        tasty({ styles: { display: '-webkit-inline-box' } });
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
        tasty({ styles: { display: 'block flexbox' } });
      `,
      errors: [{ messageId: 'invalidMod' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { display: '-webkit-flexbox' } });
      `,
      errors: [{ messageId: 'invalidMod' }],
    },
    // Only two numbers make a ratio, and only `aspectRatio` takes one.
    ...['16/x', '16/10/2', '-16/10'].map((value) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { aspectRatio: '${value}' } });
      `,
      errors: [{ messageId: 'unexpectedMod' as const }],
    })),
    ...['opacity', 'zIndex', 'flex'].map((property) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${property}: '1/2' } });
      `,
      errors: [{ messageId: 'unexpectedMod' as const }],
    })),
    // Unbalanced parentheses
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: 'rgb(255, 0, 0' } });
      `,
      errors: [{ messageId: 'unbalancedParens' }],
    },
    // !important not allowed
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '#red !important' } });
      `,
      errors: [{ messageId: 'importantNotAllowed' }],
    },
    // fill doesn't accept unknown tokens — typo 'purle'
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: 'purle' } });
      `,
      errors: [{ messageId: 'invalidMod' }],
    },
    ...['purle', 'context-fil'].map((value) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { svgFill: '${value}' } });
      `,
      errors: [{ messageId: 'invalidMod' as const }],
    })),
    // Tasty keeps one color of an svgFill and drops the rest.
    ...[
      'none #red',
      '#red #blue',
      '#red, #blue',
      '#purple 2x',
      'url(#gradient) none red',
      'url(#gradient), red',
    ].map((value) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { svgFill: '${value}' } });
      `,
      errors: [
        {
          messageId: 'multiplePaints' as const,
          data: { property: 'svgFill', value },
        },
      ],
    })),
    // ...and passes a url() paint through unexpanded, so a token fallback is
    // invalid CSS.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { svgFill: 'url(#gradient) #purple' } });
      `,
      errors: [
        { messageId: 'unexpandedPaintToken', data: { token: '#purple' } },
      ],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { svgFill: 'url(#gradient) ##purple' } });
      `,
      errors: [
        { messageId: 'unexpandedPaintToken', data: { token: '##purple' } },
      ],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { svgFill: 'url(#gradient) #fff.5' } });
      `,
      errors: [
        { messageId: 'unexpandedPaintToken', data: { token: '#fff.5' } },
      ],
    },
    // The SVG paint keywords are not background values.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: 'context-fill' } });
      `,
      errors: [{ messageId: 'invalidMod' }],
    },
    // padding doesn't accept colors
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { padding: '#red' } });
      `,
      errors: [{ messageId: 'unexpectedColor' }],
    },
    // padding invalid directional mod
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { padding: '2x topp' } });
      `,
      errors: [{ messageId: 'invalidMod' }],
    },
    // gap doesn't accept mods
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { gap: '2x foo' } });
      `,
      errors: [{ messageId: 'unexpectedMod' }],
    },
    // width invalid mod
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { width: 'medium 200px' } });
      `,
      errors: [{ messageId: 'invalidMod' }],
    },
    // border with invalid mod
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { border: '1bw sollid #red' } });
      `,
      errors: [{ messageId: 'invalidMod' }],
    },
    // radius with invalid mod
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { radius: '1r circle' } });
      `,
      errors: [{ messageId: 'invalidMod' }],
    },
    // opacity doesn't accept mods
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { opacity: 'half' } });
      `,
      errors: [{ messageId: 'unexpectedMod' }],
    },
    // State map value error
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { '': '#white', ':hover': 'purle' } } });
      `,
      errors: [{ messageId: 'invalidMod' }],
    },
    // gap doesn't accept colors
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { gap: '#red' } });
      `,
      errors: [{ messageId: 'unexpectedColor' }],
    },
    // ...including color keywords
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { padding: '2x Highlight' } });
      `,
      errors: [
        {
          messageId: 'unexpectedColor',
          data: { property: 'padding', color: 'Highlight' },
        },
      ],
    },
    // Deprecated system colors are not recognized
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: 'ButtonHighlight' } });
      `,
      errors: [{ messageId: 'invalidMod' }],
    },
  ],
});

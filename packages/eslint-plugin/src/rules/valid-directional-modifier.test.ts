import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './valid-directional-modifier.js';

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 2024, sourceType: 'module' },
});

const wrap = (styles: string) => `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${styles} } });
      `;

const BOX = ['top', 'right', 'bottom', 'left'];
const LINES =
  'thin medium thick none hidden dotted dashed solid double groove ridge inset outset'.split(
    ' ',
  );

const unknown = (word: string, known: string[]) =>
  `this style doesn't know "${word}". Its words are ${known.map((name) => `"${name}"`).join(', ')}.`;

/** A value, with what Tasty itself says about it. */
const invalid = (style: string, value: string, text: string) => ({
  code: wrap(`${style}: '${value}'`),
  errors: [
    {
      messageId: 'tastyWarning' as const,
      data: { warning: `${style}="${value}": ${text}` },
    },
  ],
});

tester.run('valid-directional-modifier', rule, {
  valid: [
    // One value per directional group — the canonical form.
    wrap(`padding: '2x top'`),
    wrap(`padding: '1x left right'`),
    wrap(`padding: '2x top, 4x right'`),
    wrap(`margin: '1x right, 2x top'`),
    wrap(`scrollMargin: '2x top, 4x bottom'`),
    wrap(`fade: '3x top, 1x bottom'`),

    // A group naming no direction keeps plain CSS shorthand order.
    wrap(`padding: '1x 2x'`),
    wrap(`padding: '1x 2x 3x 4x'`),
    wrap(`fade: '3x 1x'`),

    // `dock` is the one two-value directional form.
    wrap(`inset: '2x 4x bottom dock'`),
    wrap(`inset: '2x bottom dock'`),

    // A CSS-wide keyword carries no value of its own.
    wrap(`padding: 'inherit top'`),

    // `border` groups legitimately carry width + style + color.
    wrap(`border: '1bw solid #purple top'`),
    wrap(`border: '1bw top, 2bw bottom'`),

    // `radius` corners, and its two-value leaf form.
    wrap(`radius: '1r top-left'`),
    wrap(`radius: '1r 2r leaf'`),

    // State maps are checked per branch.
    wrap(`padding: { _: '2x top', ':hover': '4x right' }`),

    // Not style values: a `$` affix holds a selector, sub-elements recurse
    // separately, and at-rule blocks are descriptor maps.
    wrap(`Title: { $: '.active', fill: '#purple' }`),
    wrap(`'@property': { '$x': { syntax: '<number>' } }`),

    // Properties with no directional vocabulary and no direction word.
    wrap(`fill: '#purple'`),
    wrap(`width: '10x'`),

    // Sides are ordinary CSS values in many other styles.
    wrap(`verticalAlign: 'bottom'`),
    wrap(`textAlign: 'left'`),
    wrap(`textAlign: { _: 'center', compact: 'left' }`),
    wrap(
      `transformOrigin: { _: 'top center', '[data-placement="top"]': 'bottom center' }`,
    ),
    wrap(`transition: 'left 0.2s ease-in-out, top 0.2s ease-in-out'`),
    wrap(`backgroundPosition: 'top right'`),
    wrap(`objectPosition: 'bottom left'`),
    wrap(`float: 'right'`),
    wrap(`clear: 'both'`),

    // Without a side, `valid-value` reports the value.
    wrap(`padding: '1x / 2x'`),
  ],
  invalid: [
    // More than one value for the sides of a group.
    ...[
      ['padding', '2x 4x top right'],
      ['padding', '2x top 4x right'],
      ['padding', 'top 2x right 4x'],
      ['padding', '2x top, 4x 8x right'],
      ['margin', 'right 1x top 2x'],
      ['scrollMargin', '2x 4x top right'],
      ['fade', '3x 1x top bottom'],
      ['inset', '2x 4x bottom'],
    ].map(([style, value]) =>
      invalid(
        style,
        value,
        'a group with a direction takes one value. The extra values are ignored. Write comma-separated groups, such as "2x top, 4x right".',
      ),
    ),
    invalid(
      'blockPadding',
      '2x 4x start',
      'a group with a direction takes one value. The extra values are ignored. Write comma-separated groups, such as "2x start, 4x end".',
    ),

    // `dock` is of `inset` only.
    invalid('inset', 'dock', '"dock" needs a side, such as "bottom dock".'),
    invalid(
      'inset',
      '2x 4x 6x bottom dock',
      'a group with "dock" takes at most two values: one for the side it names, and one for the sides next to it. The extra values are ignored.',
    ),
    invalid('padding', '2x 4x bottom dock', unknown('dock', BOX)),

    // A word outside the style's own set.
    invalid('padding', '1x top-left', unknown('top-left', BOX)),
    invalid('padding', '2x start', unknown('start', BOX)),
    invalid('padding', '2x top longhand', unknown('longhand', BOX)),
    invalid('blockPadding', '2x top', unknown('top', ['start', 'end'])),
    invalid('border', '1bw start', unknown('start', [...BOX, ...LINES])),
    invalid('borderTop', '1bw solid left', unknown('left', LINES)),

    // Tasty can't tell which sides the group without a side is for.
    invalid(
      'padding',
      '2x top, 4x',
      'the group after a comma needs a direction, such as "2x top". A decimal number has a dot: "1.5x".',
    ),
    invalid(
      'border',
      '1bw 2bw top',
      'this style takes one width, one line style and one color. The rest is ignored.',
    ),

    // Inside a state-map branch.
    {
      code: wrap(`padding: { _: '2x top', ':hover': '2x 4x top right' }`),
      errors: [{ messageId: 'tastyWarning' }],
    },
  ],
});

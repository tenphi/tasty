/**
 * The rules of a style come after those of the styles that it wins over: see
 * `styles/weaker-names.ts`. `chunks/longhands.test.ts` checks in a browser what
 * an element gets.
 */
import { categorizeStyleKeys } from '../chunks/definitions';
import { defineHandler, registerHandlers, resetHandlers } from '../styles';
import type { Styles } from '../styles/types';

import { renderStyles } from '.';

/** The CSS of a styles object, without the class. */
function cssOf(styles: Styles) {
  return renderStyles(styles, '.t').map(
    ({ selector, declarations, startingStyle }) =>
      `${startingStyle ? '@starting-style ' : ''}&${selector.slice(2)} { ${declarations} }`,
  );
}

/** The same styles with the names in the other order. */
function reversed(styles: Styles): Styles {
  return Object.fromEntries(Object.entries(styles).reverse());
}

describe('a style whose name starts with the name of another style', () => {
  it('comes after every state of that style, in any order', () => {
    const styles: Styles = {
      overflow: { _: 'hidden', hovered: 'scroll' },
      overflowX: 'auto',
    };
    const css = [
      '&:where(:not([data-hovered])) { overflow: hidden; }',
      '&:where([data-hovered]) { overflow: scroll; }',
      '& { overflow-x: auto; }',
    ];

    expect(cssOf(styles)).toEqual(css);
    expect(cssOf(reversed(styles))).toEqual(css);
  });

  it('comes after each shorter name, and all of them after `all`', () => {
    const css = cssOf({
      backgroundPositionX: '1px',
      backgroundPosition: { _: 'top', hovered: 'left' },
      background: { _: 'red', pressed: 'blue' },
      cursor: 'pointer',
      all: { _: 'unset', focused: 'revert' },
    });
    const names = css.map((rule) => rule.match(/([\w-]+): [^:]*$/)![1]);

    // `all` resets `cursor` too.
    expect([...new Set(names)]).toEqual([
      'all',
      'background',
      'cursor',
      'background-position',
      'background-position-x',
    ]);
  });

  it('counts with the names that the element has', () => {
    // One handler has `outline` and `outlineOffset`.
    expect(
      cssOf({
        outlineColor: 'red',
        outlineOffset: { _: '1px', hovered: '2px' },
      }),
    ).toEqual([
      '& { outline-color: red; }',
      '&:where(:not([data-hovered])) { outline-offset: 1px; }',
      '&:where([data-hovered]) { outline-offset: 2px; }',
    ]);
    expect(
      cssOf({
        outlineColor: 'red',
        outline: { _: '1px solid', hovered: '2px solid' },
        outlineOffset: '1px',
      }).at(-1),
    ).toBe('& { outline-color: red; }');
  });

  it('is only one where a new word starts', () => {
    const styles: Styles = {
      containerName: 'card',
      contain: { _: 'none', hovered: 'layout' },
    };

    expect(cssOf(styles)).toEqual([
      '& { container-name: card; }',
      '&:where(:not([data-hovered])) { contain: none; }',
      '&:where([data-hovered]) { contain: layout; }',
    ]);
  });

  it('counts without a vendor prefix', () => {
    expect(
      cssOf({
        '-webkit-background-clip': 'text',
        background: 'linear-gradient(red, blue)',
      } as Styles),
    ).toEqual([
      '& { background: linear-gradient(red, blue); -webkit-background-clip: text; }',
    ]);
  });

  it('counts in kebab-case, as in CSS', () => {
    const styles = {
      // eslint-disable-next-line tasty/known-property -- as CSS writes it
      'border-top': { _: '1px solid red', hovered: '2px solid red' },
      borderTopColor: 'blue',
    } as Styles;

    expect(cssOf(styles).at(-1)).toBe('& { border-top-color: blue; }');
    expect(cssOf(reversed(styles))).toEqual(cssOf(styles));
  });

  it('is not a token, which sets a property of its own', () => {
    expect(
      cssOf({
        $size: { _: '1px', hovered: '2px' },
        $sizeTop: '1px',
        all: { _: 'unset', focused: 'revert' },
      }).at(-1),
    ).toBe('&:where([data-focused]) { all: revert; }');
  });

  it('gives no more rules than the states need', () => {
    expect(
      cssOf({
        border: '1px solid red',
        borderColor: 'red',
        color: { _: 'red', hovered: 'blue' },
      }),
    ).toHaveLength(3);
    // Each state of the shorthand meets one state of the longhand.
    expect(
      cssOf({
        border: { _: '1px solid red', hovered: '2px solid red' },
        borderColor: { _: 'red', hovered: 'blue' },
      }),
    ).toHaveLength(2);
  });

  it('stays after it where rules with the same selector merge', () => {
    expect(
      cssOf({
        color: { _: 'red', hovered: 'blue' },
        overflow: 'hidden',
        overflowX: { _: 'auto', hovered: 'clip' },
      }),
    ).toEqual([
      '&:where(:not([data-hovered])) { color: red; --current-color: red; }',
      '& { overflow: hidden; }',
      '&:where(:not([data-hovered])) { overflow-x: auto; }',
      '&:where([data-hovered]) { color: blue; --current-color: blue; overflow-x: clip; }',
    ]);
  });

  it('keeps its start value', () => {
    const textDecoration = { _: 'none', '@starting': 'underline' };

    expect(
      cssOf({
        textDecorationColor: { _: 'red', '@starting': 'blue' },
        textDecoration,
      }),
    ).toEqual([
      '& { text-decoration: none; text-decoration-color: red; }',
      '@starting-style & { text-decoration: underline; text-decoration-color: blue; }',
    ]);
    // The start value of the shorthand doesn't reset it.
    expect(cssOf({ textDecorationColor: 'red', textDecoration })).toEqual([
      '& { text-decoration: none; }',
      '@starting-style & { text-decoration: underline; }',
      '& { text-decoration-color: red; }',
    ]);
    // Its own start value for one state comes after its other value, not with the
    // `opacity` of that state.
    expect(
      cssOf({
        textDecoration,
        opacity: { _: '1', '@starting & hovered': '0' },
        textDecorationColor: { _: 'red', '@starting & hovered': 'blue' },
      }).slice(-2),
    ).toEqual([
      '& { text-decoration-color: red; }',
      '@starting-style &:where([data-hovered]) { text-decoration-color: blue; }',
    ]);
  });

  it('comes after a floor, with a floor', () => {
    const styles: Styles = {
      overflowX: { __: 'auto', focused: 'clip' },
      overflow: { __: 'hidden', hovered: 'scroll' },
    };

    expect(cssOf(styles)).toEqual([
      '& { overflow: hidden; }',
      '&:where([data-hovered]) { overflow: scroll; }',
      '& { overflow-x: auto; }',
      '&:where([data-focused]) { overflow-x: clip; }',
    ]);
  });

  it('leaves the order of two selectors', () => {
    // An element can have both classes. Then the later one wins, as in CSS.
    expect(
      cssOf({
        A: { $: '.a', border: '1px solid red', borderColor: 'red' },
        B: { $: '.b', borderColor: 'blue' },
      }),
    ).toEqual([
      '& .a { border: 1px solid red; border-color: red; }',
      '& .b { border-color: blue; }',
    ]);
  });

  it('comes after it in a sub-element too, where the others keep their order', () => {
    expect(
      cssOf({
        Title: { overflowX: 'auto', overflow: 'hidden' },
        // An edge has a physical and a logical name, and none is narrower.
        Text: { borderTopColor: 'red', borderBlockColor: 'blue' },
        Icon: { borderBlockColor: 'blue', borderTopColor: 'red' },
      }),
    ).toEqual([
      '& [data-element="Title"] { overflow: hidden; overflow-x: auto; }',
      '& [data-element="Text"] { border-top-color: red; border-block-color: blue; }',
      '& [data-element="Icon"] { border-block-color: blue; border-top-color: red; }',
    ]);
  });
});

describe('a variable that a style sets beside its property', () => {
  it.each([
    ['$bold-font-weight', 'preset', '--bold-font-weight: 600;'],
    ['--bold-font-weight', 'preset', '--bold-font-weight: 600;'],
    ['$icon-size', 'preset', '--icon-size: 1em;'],
    ['$current-color', 'color', '--current-color: green;'],
    ['#current', 'color', '--current-color: green;'],
  ])('comes after every state of it: %s', (name, style, css) => {
    const styles = {
      [name]: css.slice(0, -1).split(': ')[1],
      [style]: { _: 'red', hovered: 'blue' },
    } as Styles;

    expect(cssOf(styles).at(-1)).toBe(`& { ${css} }`);
    expect(cssOf(reversed(styles))).toEqual(cssOf(styles));
    // The page decides between two chunks.
    expect(categorizeStyleKeys(styles).size).toBe(1);
  });
});

describe('a CSS longhand next to a shorthand with another name', () => {
  it.each<[Styles, string]>([
    [
      { borderColor: 'red', borderBottomColor: 'blue' },
      'border-color: red; border-bottom-color: blue;',
    ],
    [
      { borderStyle: 'solid', borderBlockStartStyle: 'none' },
      'border-style: solid; border-block-start-style: none;',
    ],
    [
      { placeSelf: 'end', alignSelf: 'start' },
      'place-self: end; align-self: start;',
    ],
    [{ columns: 'auto', columnCount: '2' }, 'columns: auto; column-count: 2;'],
    [
      { flexFlow: 'row wrap', flexDirection: 'column' },
      'flex-flow: row wrap; flex-direction: column;',
    ],
    [{ gridGap: '1px', columnGap: '2px' }, 'grid-gap: 1px; column-gap: 2px;'],
    [
      { ruleColor: 'red', columnRuleColor: 'blue' },
      'rule-color: red; column-rule-color: blue;',
    ],
    [
      { containIntrinsicSize: '1px', containIntrinsicHeight: '2px' },
      'contain-intrinsic-size: 1px; contain-intrinsic-height: 2px;',
    ],
    [
      { cornerLeftShape: 'bevel', cornerTopLeftShape: 'round' },
      'corner-left-shape: bevel; corner-top-left-shape: round;',
    ],
    [
      { '-webkit-mask': 'none', maskSize: '1px' },
      '-webkit-mask: none; mask-size: 1px;',
    ],
  ])('comes after it, in any order and place: %o', (styles, css) => {
    for (const own of [styles, reversed(styles)]) {
      expect(cssOf(own)).toEqual([`& { ${css} }`]);
      expect(cssOf({ Icon: own })).toEqual([
        `& [data-element="Icon"] { ${css} }`,
      ]);
    }
  });

  it('comes after every state of it', () => {
    expect(
      cssOf({
        borderBottomColor: 'red',
        borderColor: { _: 'blue', hovered: 'green' },
      }),
    ).toEqual([
      '&:where(:not([data-hovered])) { border-color: blue; }',
      '&:where([data-hovered]) { border-color: green; }',
      '& { border-bottom-color: red; }',
    ]);
  });

  it('is not one with a word that makes it another thing', () => {
    const styles: Styles = { borderImageWidth: '1', borderWidth: '2px' };

    expect(cssOf({ Icon: styles })).toEqual([
      '& [data-element="Icon"] { border-image-width: 1; border-width: 2px; }',
    ]);
  });
});

describe('a plain CSS property next to a style of Tasty that writes it', () => {
  it.each<[Styles, string]>([
    [
      { marginTop: '16px', marginInline: 'auto' },
      '& { margin-top: 16px; margin-inline: auto; }',
    ],
    // Next to `margin`, the style of a side writes all of them.
    [
      { margin: '1px', marginTop: '16px', marginInline: 'auto' },
      '& { margin: 16px 1px 1px 1px; margin-inline: auto; }',
    ],
    [
      { paddingLeft: '1px', paddingBlockEnd: '2px' },
      '& { padding-left: 1px; padding-block-end: 2px; }',
    ],
    [
      { borderTop: '1px solid blue', borderColor: 'red' },
      '& { border-top: 1px solid blue; border-color: red; }',
    ],
    [
      { inlineBorder: '1px solid blue', borderColor: 'red' },
      '& { border-inline: 1px solid blue; border-color: red; }',
    ],
    // The style has another name.
    [
      { radius: '6px', borderTopLeftRadius: '0' },
      '& { border-radius: 6px; border-top-left-radius: 0; }',
    ],
    [
      { radius: '6px', borderRadius: '2px' },
      '& { border-radius: 6px; border-radius: 2px; }',
    ],
    [
      { whiteSpace: 'pre-line', textWrap: 'nowrap' },
      '& { white-space: pre-line; text-wrap: nowrap; }',
    ],
    [
      { textOverflow: 'clip', overflowX: 'auto' },
      '& { text-overflow: clip; white-space: nowrap; overflow: hidden; overflow-x: auto; }',
    ],
  ])('comes after it, in any order: %o', (styles, css) => {
    expect(cssOf(styles)).toEqual([css]);
    expect(cssOf(reversed(styles))).toEqual([css]);
  });

  it('is not a token with a similar name', () => {
    const styles: Styles = { '$my-radius': '1px', radius: '$my-radius' };

    expect(cssOf(styles)).toEqual([
      '& { --my-radius: 1px; border-radius: var(--my-radius); }',
    ]);
  });

  it('comes after every state of it', () => {
    expect(
      cssOf({
        marginInline: 'auto',
        marginTop: { _: '0', hovered: '1px' },
      }),
    ).toEqual([
      '&:where(:not([data-hovered])) { margin-top: 0; }',
      '&:where([data-hovered]) { margin-top: 1px; }',
      '& { margin-inline: auto; }',
    ]);
    // Its own states need no more rules.
    expect(
      cssOf({
        marginInline: { _: 'auto', hovered: '2px' },
        marginTop: '1px',
      }),
    ).toEqual([
      '& { margin-top: 1px; }',
      '&:where(:not([data-hovered])) { margin-inline: auto; }',
      '&:where([data-hovered]) { margin-inline: 2px; }',
    ]);
  });

  it('stays after it where rules with the same selector merge', () => {
    // `content` comes first, and has the selector of `margin-inline`.
    const rules = renderStyles(
      {
        Before: {
          $: '&::before',
          content: '"x"',
          marginTop: { _: '0', '@root(dark)': '1px' },
          marginInline: '2px',
        },
      },
      '.t',
    );

    expect(
      rules.map(({ declarations, layer }) => [declarations, layer]),
    ).toEqual([
      ['content: "x";', undefined],
      ['margin-top: 0;', undefined],
      ['margin-top: 1px;', undefined],
      ['margin-inline: 2px;', 1],
    ]);
  });
});

describe('a logical style of Tasty next to a physical one', () => {
  it.each<[Styles, string]>([
    [
      { margin: '16px top', inlineMargin: 'auto' },
      '& { margin: 16px 0 0 0; margin-inline: auto; }',
    ],
    [
      { paddingTop: '1px', padding: '2px', blockPadding: '3px' },
      '& { padding: 1px 2px 2px 2px; padding-block: 3px; }',
    ],
    [{ top: '1px', inlineInset: '2px' }, '& { top: 1px; inset-inline: 2px; }'],
    [
      { border: '1px solid red', blockBorder: '2px solid red' },
      '& { border: 1px solid red; border-block: 2px solid red; }',
    ],
    // A plain property is still after both.
    [
      { marginInlineEnd: '1px', inlineMargin: 'auto', margin: '2px' },
      '& { margin: 2px; margin-inline: auto; margin-inline-end: 1px; }',
    ],
  ])('comes after it, in any order: %o', (styles, css) => {
    expect(cssOf(styles)).toEqual([css]);
    expect(cssOf(reversed(styles))).toEqual([css]);
  });
});

describe('names of custom handlers', () => {
  afterEach(resetHandlers);

  it('can start with each other', () => {
    // Each handler has a name that starts with a name of the other one, so one
    // of the two has to be first. Both keep all their rules.
    const glow = defineHandler(
      ['glow', 'haloColor'],
      ({ glow, haloColor }) => ({
        'box-shadow': glow,
        'outline-color': haloColor,
      }),
    );
    const halo = defineHandler(
      ['halo', 'glowColor'],
      ({ halo, glowColor }) => ({
        outline: halo,
        'text-shadow': glowColor,
      }),
    );
    registerHandlers([{ handler: glow }, { handler: halo }]);

    expect(
      cssOf({
        glow: { _: 'none', hovered: '0 0 1px red' },
        glowColor: 'none',
        halo: 'none',
        haloColor: 'red',
      }),
    ).toEqual([
      '& { outline: none; text-shadow: none; }',
      '&:where(:not([data-hovered])) { box-shadow: none; outline-color: red; }',
      '&:where([data-hovered]) { box-shadow: 0 0 1px red; outline-color: red; }',
    ]);
  });
});

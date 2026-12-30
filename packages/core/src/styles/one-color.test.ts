/**
 * Most styles have a place for one color. A second one, and a color that the
 * parser drops, must not end in CSS that the browser rejects without a word.
 */
import { configure, resetConfig } from '../config';
import { renderStyles } from '../pipeline';
import { resetStyleWarnings } from '../utils/warnings';

import type { Styles } from './types';

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  // Drops the cached rules, so that a style warns in each test that has it.
  resetConfig();
  resetStyleWarnings();
  vi.stubEnv('NODE_ENV', 'development');
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {
    /* noop */
  });
});

afterEach(() => {
  warn.mockRestore();
  vi.unstubAllEnvs();
});

/** The declarations of a styles object with one rule or none. */
function declarationsOf(styles: Styles): string {
  return renderStyles(styles, '.t')
    .map((rule) => rule.declarations)
    .join(' ')
    .replace(/ --current-color:.*/, '');
}

const PLUS =
  'To paint a color over another one, join them with a plus: ' +
  '"#surface+#dark.04".';

describe('a second color', () => {
  it.each<[Styles, string]>([
    [{ color: '#a #b.04' }, 'color: var(--a-color);'],
    [{ color: '#a 4%, #b' }, 'color: var(--a-color);'],
    [{ fill: '#a 4%' }, 'background-color: var(--a-color);'],
    [{ svgFill: '#a #b.04' }, 'fill: var(--a-color);'],
    [{ '#t': '#a #b.04' }, '--t-color: var(--a-color);'],
    [{ '#t': '#a 4%, #b' }, '--t-color: var(--a-color);'],
  ])('is left out, with a warning: %o', (styles, expected) => {
    expect(declarationsOf(styles)).toBe(expected);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      `[Tasty] "${Object.values(styles)[0]}": only the first color is used ` +
        `here. ${PLUS}`,
    );
  });

  it.each<[Styles, string]>([
    [{ border: '1bw #a #b.04' }, 'border: 1px solid var(--a-color);'],
    [{ borderTop: '1bw #a #b' }, 'border-top: 1px solid var(--a-color);'],
    [{ outline: '1ow #a #b.04' }, 'outline: 3px solid var(--a-color);'],
    [{ shadow: '0 1x 2x #a #b' }, 'box-shadow:  0 8px 16px var(--a-color);'],
  ])('is left out of a line and a shadow: %o', (styles, expected) => {
    expect(declarationsOf(styles)).toBe(expected);

    const [[name, value]] = Object.entries(styles);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      `[Tasty] ${name}="${value}": this style takes one color. ${PLUS}`,
    );
  });

  it.each<[Styles, string]>([
    [{ color: '#a $b' }, 'color: var(--a-color);'],
    [{ color: '#a !important' }, 'color: var(--a-color);'],
    [{ svgFill: 'url(#gradient), red' }, 'fill: red;'],
    // A color function is read without the parser, and only on its own.
    [{ color: 'rgb(1 2 3) none' }, 'color: rgb(1 2 3);'],
    [{ color: 'var(--a-color) none' }, 'color: var(--a-color);'],
    [
      { color: 'hsl(calc(1 * 2) 50% 50%) none' },
      'color: hsl(calc(1 * 2) 50% 50%);',
    ],
  ])('gets no advice on colors when it is none: %o', (styles, expected) => {
    expect(declarationsOf(styles)).toBe(expected);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      `[Tasty] "${Object.values(styles)[0]}": only the color is used here. ` +
        'The rest is ignored.',
    );
  });

  it.each<[Styles, string]>([
    [{ color: '#a + #b.04' }, '#a+#b.04'],
    [{ '#t': '#a + #b.04' }, '#a+#b.04'],
    [{ border: '1bw #a + #b.04' }, '1bw #a+#b.04'],
    [{ fill: '#a + #b.04' }, '#a+#b.04'],
    [{ caretColor: '#a + #b.04' }, '#a+#b.04'],
  ])('gets the right form when only spaces are wrong: %o', (styles, right) => {
    declarationsOf(styles);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(`Write "${right}"`),
    );
  });

  it.each<Styles>([
    { border: '1bw #a, 2bw #b top' },
    { border: '1bw $x-color' },
    { shadow: '0 1x 2x #a, 0 2x 4x #b' },
    { outline: '1ow #a / 1x' },
    { svgFill: 'url(#gradient) red' },
    { fade: '2x top #a #b' },
    { scrollbar: 'thin #a #b' },
    { borderColor: '#a #b' },
  ])('is right where a style takes more: %o', (styles) => {
    declarationsOf(styles);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('a plain CSS property for a color', () => {
  it.each<[Styles, string]>([
    [{ caretColor: '#a #b' }, 'caret-color: var(--a-color) var(--b-color);'],
    [
      { outlineColor: '#a 4%, #b' },
      'outline-color: var(--a-color) 4%, var(--b-color);',
    ],
    [{ caretColor: '#a $b' }, 'caret-color: var(--a-color) var(--b);'],
    [{ accentColor: 'red auto' }, 'accent-color: red auto;'],
    [{ borderTopColor: 'red blue' }, 'border-top-color: red blue;'],
    [
      { '-webkit-text-fill-color': 'red blue' },
      '-webkit-text-fill-color: red blue;',
    ],
    [{ stroke: 'red blue' }, 'stroke: red blue;'],
    [{ columnRuleColor: 'red, red blue' }, 'column-rule-color: red, red blue;'],
  ])('takes one, and keeps what is written: %o', (styles, expected) => {
    expect(declarationsOf(styles)).toBe(expected);

    const [[name, value]] = Object.entries(styles);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      `[Tasty] ${name.replace('-webkit-text-fill-color', 'textFillColor')}=` +
        `"${value}": this style takes one color. ${PLUS}`,
    );
  });

  it.each<[Styles, string]>([
    [{ borderColor: '#a #b #a #b #a' }, 'this style takes at most 4 colors.'],
    [{ borderInlineColor: '#a #b #a' }, 'this style takes at most 2 colors.'],
    [{ scrollbarColor: '#a #b #a' }, 'this style takes at most 2 colors.'],
    [{ borderColor: '#a, #b' }, 'this style reads no comma.'],
    [{ stroke: 'url(#g), red' }, 'this style reads no comma.'],
    [
      { borderColor: '#a / #b' },
      'this style reads no slash. Write a space instead.',
    ],
    [
      { borderColor: '#a / 50%' },
      'this style reads no slash. For an opacity, write "#name.5".',
    ],
    [
      { caretColor: '#a / .5' },
      'this style reads no slash. For an opacity, write "#name.5".',
    ],
    [
      { color: 'rgb-brand' },
      '"rgb-brand" is no color. A color token has a "#": "#rgb-brand".',
    ],
    [{ caretColor: '#a 4%' }, 'this style doesn\'t take "4%".'],
    [{ backgroundColor: '#a 4%' }, 'this style doesn\'t take "4%".'],
    [{ outlineColor: '1bw #a' }, 'this style doesn\'t take "1px".'],
    [{ borderColor: '#a 4%' }, 'this style doesn\'t take "4%".'],
    [{ columnRuleColor: '#a, 1px' }, 'this style doesn\'t take "1px".'],
    [
      { accentColor: 'surface' },
      '"surface" is no color. A color token has a "#": "#surface".',
    ],
    [
      { borderColor: '#a top' },
      '"top" is no color. A color token has a "#": "#top".',
    ],
    [
      { backgroundColor: '#a top' },
      '"top" is no color. A color token has a "#": "#top".',
    ],
    [
      { caretColor: 'none' },
      '"none" is no color. Write "transparent", or false for no value.',
    ],
  ])('says what is wrong: %o', (styles, problem) => {
    declarationsOf(styles);

    const [[name, value]] = Object.entries(styles);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      `[Tasty] ${name}="${value}": ${problem}`,
    );
  });

  it('says that a color function has no end', () => {
    declarationsOf({ color: 'rgb(255, 0, 0' });

    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('a ")" is missing'),
    );
  });

  it.each<Styles>(
    [
      ...['auto', 'currentColor', 'transparent', 'inherit', 'revert-layer'],
      ...['#a', '#a.5', '#a+#b.04', '(#a, #b)', '$a', '$a-color', 'var(--a)'],
      ...[
        'light-dark(#a, #b)',
        'color-mix(in srgb, #a 4%, white)',
        'Highlight',
      ],
      ...['if(media(print): red; else: blue)', 'red !important', '$$tint(#a)'],
      // One of the two can be empty.
      '$a $b',
    ].map((caretColor) => ({ caretColor })),
  )('takes one color: %o', (styles) => {
    declarationsOf(styles);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each<Styles>([
    { borderColor: '#a #b #a #b' },
    { borderColor: '#a #b #a $b !important' },
    { borderInlineColor: '#a #b' },
    { borderBlockColor: '$a $b' },
    { scrollbarColor: '#a #b' },
    { columnRuleColor: '#a, #b, repeat(2, red)' },
    { stroke: 'url(#g) red' },
    { stroke: 'none' },
    { stroke: 'context-stroke' },
    { strokeWidth: '2' },
    { colorScheme: 'light dark' },
  ])('takes what CSS takes: %o', (styles) => {
    declarationsOf(styles);
    expect(warn).not.toHaveBeenCalled();
  });

  it('is left alone when the project has a handler for it', () => {
    configure({ handlers: { caretColor: () => ({ 'caret-color': 'red' }) } });
    expect(declarationsOf({ caretColor: 'brand ##x' })).toBe(
      'caret-color: red;',
    );
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('a color that the parser drops', () => {
  it.each<[Styles, string]>([
    [{ fill: 'white+#b.04' }, ''],
    [{ color: '(#a.5, #b)' }, ''],
    [{ svgFill: '#a/50' }, ''],
    [{ stroke: '#a#b.25' }, ''],
    [{ image: '#a/50' }, ''],
    [{ '#t': 'white+#b.04' }, ''],
    [{ border: '2bw #b.4%' }, 'border: 2px solid var(--border-color);'],
    [{ shadow: '0 1x 2x (#a)' }, 'box-shadow:  0 8px 16px ;'],
  ])('leaves no broken CSS, and one warning: %o', (styles, expected) => {
    expect(declarationsOf(styles)).toBe(expected);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('is ignored'),
    );
  });
});

describe('`shadow`', () => {
  it.each([
    ['$x-color', 'var(--x-color)'],
    [
      '($x-color, #b+#c.25)',
      'var(--x-color, color-mix(in srgb, var(--c-color) 25%, var(--b-color)))',
    ],
  ])('writes the color of a property once: %s', (color, expected) => {
    expect(declarationsOf({ shadow: `0 0 1x ${color}` })).toBe(
      `box-shadow:  0 0 8px ${expected};`,
    );
  });
});

describe('a replace token that holds a reference of any name', () => {
  beforeEach(() => {
    configure({ replaceTokens: { '#brand': 'var(--brand)' } });
  });

  it.each<[Styles, string]>([
    [{ fill: '#brand' }, 'background-color: var(--brand);'],
    [{ border: '1bw #brand' }, 'border: 1px solid var(--brand);'],
    [
      { outline: '1ow #brand.5' },
      'outline: 3px solid color-mix(in oklab, var(--brand) 50%, transparent);',
    ],
  ])('is a color: %o', (styles, expected) => {
    expect(declarationsOf(styles)).toBe(expected);
    expect(warn).not.toHaveBeenCalled();
  });
});

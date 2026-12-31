/** What `undefined`, `null`, `false` and `'@inherit'` mean as the value of a state. */

import type { Styles } from '../styles/types';
import { mergeStyles } from '../utils/merge-styles';
import { resetStyleWarnings } from '../utils/warnings';

import { renderStyles } from './index';

const css = (styles: Styles) =>
  renderStyles(styles, '.t').map(
    (rule) =>
      `${rule.startingStyle ? '@starting-style ' : ''}${rule.selector} { ${rule.declarations} }`,
  );

/** How a map looks in each place where one can stand. */
const PLACES: [string, (map: object) => Styles][] = [
  ['a style', (map) => ({ order: map }) as Styles],
  ['a sub-element', (map) => ({ Icon: { order: map } }) as Styles],
  ['a token', (map) => ({ $size: map }) as Styles],
];

describe.each(PLACES)('a state of %s', (_name, place) => {
  const same = (a: object, b: object) =>
    expect(css(place(a))).toEqual(css(place(b)));

  it('is not written when it is `undefined`', () => {
    same({ _: 1, hovered: undefined, pressed: 2 }, { _: 1, pressed: 2 });
    same({ _: undefined, hovered: 1 }, { hovered: 1 });
    same({ __: undefined, _: 1, hovered: 2 }, { _: 1, hovered: 2 });
  });

  it('is not there when it is `null`', () => {
    same({ _: 1, hovered: null, pressed: 2 }, { _: 1, pressed: 2 });
    same({ _: null, hovered: 1 }, { hovered: 1 });
    expect(css(place({ _: null }))).toEqual([]);
  });

  it('has no value when it is `false`', () => {
    expect(css(place({ _: 1, hovered: false }))).toEqual(
      css(place({ '!hovered': 1 })),
    );
    // The floor shows there.
    expect(css(place({ __: 1, _: 2, hovered: false }))).toEqual([
      ...css(place({ __: 1 })),
      ...css(place({ '!hovered': 2 })),
    ]);
  });
});

describe('a state without a value', () => {
  it('is not in `@starting-style`', () => {
    for (const value of [undefined, null, false]) {
      expect(css({ order: { _: 1, '@starting': value } })).toEqual([
        '.t { order: 1; }',
      ]);
    }
  });

  it('keeps the default over the floor', () => {
    for (const hovered of [undefined, null]) {
      expect(css({ order: { __: 1, _: 2, hovered } })).toEqual([
        '.t { order: 2; }',
      ]);
    }
    expect(css({ order: { __: 1, _: 2, 'a b': 3 } })).toEqual([
      '.t { order: 2; }',
    ]);
  });

  it('takes a longhand away from its shorthand only with `false`', () => {
    expect(css({ fill: '#a', backgroundColor: { hovered: false } })).toEqual([
      '.t:where(:not([data-hovered])) { background-color: var(--a-color); }',
    ]);
    expect(css({ fill: '#a', backgroundColor: { hovered: null } })).toEqual([
      '.t { background-color: var(--a-color); }',
    ]);
  });
});

describe('two sub-elements for the same element', () => {
  const winner = (map: object) =>
    css({
      Active: { $: '> div', order: map },
      Row: { $: '> div', order: 0 },
    } as Styles).at(-1);

  it('lets a state win over a plain value, also when the default is `null`', () => {
    const active = '.t > div:where([data-active]) { order: 1; }';
    for (const base of [2, false, null]) {
      expect(winner({ _: base, '@own(active)': 1 })).toBe(active);
      // A package can still have the keys of Tasty 3.
      expect(winner({ '': base, '@own(active)': 1 })).toBe(active);
    }
  });
});

describe('an extension', () => {
  const base: Styles = { order: { _: 1, hovered: 2 } };
  const extended = (order: object) =>
    css(mergeStyles(base, { order } as Styles));

  it('keeps the inherited state for `undefined`', () => {
    expect(extended({ hovered: undefined })).toEqual(css(base));
    expect(extended({ _: undefined, pressed: 3 })).toEqual(
      css({ order: { _: 1, hovered: 2, pressed: 3 } }),
    );
  });

  it('removes the inherited state for `null`', () => {
    expect(extended({ hovered: null })).toEqual(['.t { order: 1; }']);
    expect(extended({ _: null })).toEqual([]);
    expect(extended({ _: null, pressed: 3 })).toEqual(
      css({ order: { pressed: 3 } }),
    );
  });

  it('turns the inherited state off for `false`', () => {
    expect(extended({ hovered: false })).toEqual(
      css({ order: { '!hovered': 1 } }),
    );
  });
});

describe('a value that is none', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'development');
    resetStyleWarnings();
    warn = vi.spyOn(console, 'warn').mockReturnValue();
  });

  afterEach(() => {
    warn.mockRestore();
    vi.unstubAllEnvs();
  });

  it("is an '@inherit' in a state without one below", () => {
    expect(css({ fill: { _: '#inh', hovered: '@inherit' } })).toEqual([
      '.t { background-color: var(--inh-color); }',
    ]);
    expect(warn.mock.calls).toEqual([
      [
        `[Tasty] The state "hovered" of "fill" has the value '@inherit', but ` +
          `the parent has no such state. Tasty ignores it.`,
      ],
    ]);
  });

  it("is an '@inherit' as the value of a style", () => {
    const styles = mergeStyles({ fill: '#a' }, { fill: '@inherit', order: 7 });

    expect(css(styles)).toEqual(['.t { order: 7; }']);
    expect(warn.mock.calls).toEqual([
      [
        `[Tasty] "fill" has the value '@inherit'. It works only for a state ` +
          `in a state map. Tasty ignores the style.`,
      ],
    ]);
  });

  it('is an array', () => {
    const styles = {
      flow: ['row'],
      order: { _: 1, hovered: [2] },
      Icon: { $size: [] },
      Label: ['row'],
    } as unknown as Styles;

    expect(css(styles)).toEqual(css({ order: { _: 1, hovered: false } }));
    expect(warn.mock.calls.map(([text]) => text)).toEqual(
      [
        ['$size', ''],
        ['Label', 'row'],
        ['flow', 'row'],
        ['order', '2'],
      ].map(
        ([style, value]) =>
          `[Tasty] "${style}" has an array, [${value}], so Tasty ignores it. ` +
          `Write one value, without the brackets.`,
      ),
    );
  });
});

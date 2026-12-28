import { describe, it, expect } from 'vitest';
import {
  getStateAtoms,
  isSelectorKey,
  isStateNotation,
  parseStateDefinition,
  parseStateKey,
} from './state-key-parser.js';

describe('state-key-parser', () => {
  describe('valid state keys', () => {
    it('accepts empty string', () => {
      const result = parseStateKey('');
      expect(result.errors).toHaveLength(0);
    });

    it('accepts boolean modifiers', () => {
      const result = parseStateKey('hovered');
      expect(result.errors).toHaveLength(0);
    });

    it('accepts value modifiers', () => {
      const result = parseStateKey('theme=dark');
      expect(result.errors).toHaveLength(0);
    });

    it('accepts pseudo-classes', () => {
      const result = parseStateKey(':hover');
      expect(result.errors).toHaveLength(0);
    });

    it.each([
      ':dir(rtl)',
      ':lang(en)',
      ':popover-open',
      ':open',
      ':modal',
      ':fullscreen',
      ':defined',
      ':user-valid',
      ':user-invalid',
      ':scope',
      ':target-within',
      ':playing',
      ':paused',
      ':muted',
      ':state(checked)',
      ':host(.compact)',
      ':active-view-transition-type(slide)',
    ])('accepts the standard pseudo-class %s', (key) => {
      expect(parseStateKey(key).errors).toEqual([]);
    });

    it('reports unknown pseudo-classes', () => {
      expect(parseStateKey(':hovered').errors).toEqual([
        expect.objectContaining({
          message: "Unknown pseudo-class ':hovered'.",
        }),
      ]);
    });

    it('accepts combined states', () => {
      const result = parseStateKey('hovered & !disabled');
      expect(result.errors).toHaveLength(0);
    });

    it('accepts OR operator', () => {
      const result = parseStateKey('hovered | focused');
      expect(result.errors).toHaveLength(0);
    });

    it('accepts class selectors', () => {
      const result = parseStateKey('.active');
      expect(result.errors).toHaveLength(0);
    });

    it('accepts attribute selectors', () => {
      const result = parseStateKey('[aria-expanded="true"]');
      expect(result.errors).toHaveLength(0);
    });

    it('accepts @media queries', () => {
      const result = parseStateKey('@media(w < 768px)');
      expect(result.errors).toHaveLength(0);
    });

    it('accepts @root states', () => {
      const result = parseStateKey('@root(theme=dark)');
      expect(result.errors).toHaveLength(0);
    });

    it('accepts @parent states', () => {
      const result = parseStateKey('@parent(hovered)');
      expect(result.errors).toHaveLength(0);
    });

    it('accepts @parent with direct parent', () => {
      const result = parseStateKey('@parent(hovered, >)');
      expect(result.errors).toHaveLength(0);
    });

    it.each([
      '@parent(X, >)',
      '@parent(Control-Group & !disabled, >)',
      '@parent([title=")"], >)',
      ':has(> [title=") ] Group"] + Icon)',
      '(x, .y) & @parent(Group | Other)',
    ])('accepts %s', (key) => {
      expect(parseStateKey(key).errors).toEqual([]);
    });

    it('preserves quoted delimiters and splits commas between states', () => {
      const values = [
        'theme=dark',
        String.raw`label="One \", Two"`,
        '[title="A, B]"]',
        ':has(> Control-Group[title=") ] Group"])',
      ];
      const key = values.join(',');
      expect(parseStateKey(key).errors).toEqual([]);
      expect(getStateAtoms(key)).toEqual(
        values.map((value) => ({ value, own: false })),
      );
    });

    it('accepts @starting', () => {
      const result = parseStateKey('@starting');
      expect(result.errors).toHaveLength(0);
    });

    it('accepts @supports', () => {
      const result = parseStateKey('@supports(display: grid)');
      expect(result.errors).toHaveLength(0);
    });

    it('accepts container queries', () => {
      const result = parseStateKey('@(w < 600px)');
      expect(result.errors).toHaveLength(0);
    });

    it('accepts @media range queries', () => {
      const result = parseStateKey('@media(600px <= w < 1200px)');
      expect(result.errors).toHaveLength(0);
    });

    it('accepts value modifier operators', () => {
      expect(parseStateKey('size^=sm').errors).toHaveLength(0);
      expect(parseStateKey('size$=lg').errors).toHaveLength(0);
      expect(parseStateKey('size*=med').errors).toHaveLength(0);
    });

    it.each(['_', '__'])('accepts the standalone "%s"', (key) => {
      const result = parseStateKey(key);
      expect(result.errors).toHaveLength(0);
    });
  });

  describe('invalid state keys', () => {
    it('reports unrecognized characters', () => {
      const result = parseStateKey('???');
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('reports numeric-starting tokens', () => {
      const result = parseStateKey('123invalid');
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it.each(['@media()', '@supports( )', '@()', '@parent()'])(
      'reports the empty %s',
      (key) => {
        expect(parseStateKey(key).errors).toHaveLength(1);
      },
    );

    it.each([
      ['hovered pressed', 'there is no operator before "pressed"'],
      ['hovered || pressed', 'write "|" instead of "||"'],
      ['hovered)', 'nothing opens the ")"'],
      ['hovered ^', 'a state is missing at the end'],
      ['a & :is(.a', 'a ")" is missing'],
      ['@Media(w < 1px)', 'write @media(…) instead of @Media(…)'],
      ['size=', '"=" needs a value right after it: size=large'],
      [
        '@root(@media(w < 1px))',
        '@root() can\'t contain "@media(w < 1px)". Write @root(…) & @media(w < 1px)',
      ],
      ['_ & a', '"_" and "__" can\'t be combined with other states'],
    ])('says about %s what Tasty says', (key, reason) => {
      expect(parseStateKey(key).errors).toEqual([
        {
          message: `State key "${key}" is not valid: ${reason}. Tasty ignores this key.`,
        },
      ]);
    });

    it('says how to write a pseudo-class', () => {
      expect(parseStateKey(':HOVER').errors).toEqual([
        { message: "Unknown pseudo-class ':HOVER'. Write it as ':hover'." },
      ]);
    });

    it('reports only the key that Tasty ignores, not the names in it', () => {
      expect(parseStateKey(':hovr :focus').errors).toEqual([
        {
          message:
            'State key ":hovr :focus" is not valid: there is no operator before ":focus". Tasty ignores this key.',
        },
      ]);
    });

    it.each([':-webkit-autofill', ':-moz-focusring', ':-moz-locale-dir(rtl)'])(
      'accepts the vendor pseudo-class %s',
      (key) => {
        expect(parseStateKey(key).errors).toEqual([]);
      },
    );

    it('reports a pseudo-class only the browser itself can use', () => {
      expect(parseStateKey(':-internal-autofill-selected').errors).toHaveLength(
        1,
      );
    });

    it.each([
      '@media(1/1 < aspect-ratio < 2/1)',
      '@media(1dppx <= resolution < 3dppx)',
      '@media(8 <= color <= 10)',
      '@(1/2 < aspect-ratio < 2/1)',
      '@(200px < bs < 400px)',
    ])('accepts the range %s', (key) => {
      expect(parseStateKey(key).errors).toEqual([]);
    });

    it.each([
      '@media(prefers-color-scheme: dark)',
      '@media(prefers-reduced-motion)',
      '@media(min-width: 40x)',
      '@media(max-w: 600px)',
      '@media(WIDTH < 600px)',
      '@media(device-posture: folded)',
      '@media(print)',
      '@media((hover) and (not (w < 600px)))',
      // Of one browser, and of the project.
      '@media(-webkit-min-device-pixel-ratio: 2)',
      '@media(min--moz-device-pixel-ratio: 2)',
      '@media(--narrow)',
      '@(orientation: portrait)',
      '@(card, max-inline-size: 40x)',
      '@(scroll-state(stuck: top))',
      '@($variant=dark)',
    ])('knows the features of %s', (key) => {
      expect(parseStateKey(key).errors).toEqual([]);
    });

    it.each([
      ['@media(is < 600px)', 'inline-size', "'width'"],
      ['@media(min-bs: 40x)', 'min-block-size', "'min-height'"],
      ['@media(min-width >= 600px)', 'min-width', "'width'"],
      ['@media(dark)', 'dark', "'prefers-color-scheme: dark'"],
      [
        '@media(prefers-light)',
        'prefers-light',
        "'prefers-color-scheme: light'",
      ],
      ['@media(landscape)', 'landscape', "'orientation: landscape'"],
      ['@media(color-scheme: dark)', 'color-scheme', "'prefers-color-scheme'"],
      ['@media((dark) and (hover))', 'dark', "'prefers-color-scheme: dark'"],
      [
        '@media(1px < widht < 2px)',
        'widht',
        "a media feature of CSS, such as 'width'",
      ],
      ['@media(tv)', 'tv', "a media feature of CSS, such as 'width'"],
      [
        '@media(constructor)',
        'constructor',
        "a media feature of CSS, such as 'width'",
      ],
      [
        '@(1dppx < resolution < 2dppx)',
        'resolution',
        'one of width, height, inline-size, block-size, aspect-ratio, orientation',
      ],
    ])('reports the feature of %s', (key, name, advice) => {
      expect(parseStateKey(key).errors).toEqual([
        { message: `Unknown feature '${name}' in '${key}'. Write ${advice}.` },
      ]);
    });

    it('checks @root() after @own()', () => {
      const result = parseStateKey('@own(:hover) & @root(@dark & :hovr)');
      expect(result.errors).toEqual([
        { message: "Unknown pseudo-class ':hovr'." },
      ]);
      expect(result.referencedAliases).toEqual(['@dark']);
      expect(result.hasOwn).toBe(true);
    });

    it('checks what follows nested parentheses', () => {
      expect(
        parseStateKey(':nth-child(2n+1 of :is(.a)) | :hovr').errors,
      ).toEqual([{ message: "Unknown pseudo-class ':hovr'." }]);
    });
  });

  describe('parseStateDefinition', () => {
    it.each([
      [
        'hovered pressed',
        '"@a" is "hovered pressed": there is no operator before "pressed"',
      ],
      ['_', '"@a" is "_": cannot read "_"'],
      ['@a & hovered', '"@a" is circular: @a → @a'],
    ])('says about the definition %s what Tasty says', (value, reason) => {
      expect(parseStateDefinition('@a', value).errors).toEqual([
        {
          message: `State key "@a" is not valid: ${reason}. Tasty ignores this key.`,
        },
      ]);
    });

    it('takes other aliases for defined ones, and checks the names', () => {
      expect(parseStateDefinition('@a', '@b & :hover').errors).toEqual([]);
      expect(parseStateDefinition('@a', '@b & :hovr').errors).toEqual([
        { message: "Unknown pseudo-class ':hovr'." },
      ]);
    });
  });

  describe('@own tracking', () => {
    it('tracks @own usage', () => {
      const result = parseStateKey('@own(hovered)');
      expect(result.hasOwn).toBe(true);
    });

    it('does not track @own in regular states', () => {
      const result = parseStateKey('hovered');
      expect(result.hasOwn).toBe(false);
    });
  });

  describe('alias tracking', () => {
    it('tracks @alias references', () => {
      const result = parseStateKey('@mobile');
      expect(result.referencedAliases).toContain('@mobile');
    });

    it('does not track built-in prefixes as aliases', () => {
      const result = parseStateKey('@media(w < 768px)');
      expect(result.referencedAliases).toHaveLength(0);
    });
  });

  describe('getStateAtoms', () => {
    it('lists atoms without operators, marking those inside @own()', () => {
      expect(
        getStateAtoms(':focus & !@own(:hover | [open]), @parent(hovered, >)'),
      ).toEqual([
        { value: ':focus', own: false },
        { value: ':hover', own: true },
        { value: '[open]', own: true },
        { value: '@parent(hovered, >)', own: false },
      ]);
    });

    it('keeps functional pseudo-classes and modifiers whole', () => {
      expect(getStateAtoms('@own(:not([open]) & theme=dark)')).toEqual([
        { value: ':not([open])', own: true },
        { value: 'theme=dark', own: true },
      ]);
    });
  });
});

describe('isStateNotation', () => {
  it.each([
    '_',
    '__',
    ':hover',
    '.active',
    '[open]',
    '!hovered',
    'theme=danger',
    'hovered & pressed',
    'hovered | @mobile',
    '(hovered | focused) & !disabled',
    '@media(w < 600px)',
    '@media(dark)',
    '@mobile & hovered',
  ])('takes %s for a state', (key) => {
    expect(isStateNotation(key)).toBe(true);
  });

  it.each([
    'hovered',
    'hovered, focused',
    'font-size',
    '--gap',
    '$gap',
    '#accent',
    'Title',
    '@mobile',
    '@keyframes',
    '&:hover',
    '> span',
    'a:hover',
    'input[type="text"]',
  ])('leaves %s alone', (key) => {
    expect(isStateNotation(key)).toBe(false);
  });
});

describe('isSelectorKey', () => {
  it.each([
    '&:hover',
    '.active',
    ':hover',
    '::before',
    '[open] > a',
    '> a',
    '*',
    'h1, h2',
    'div p',
    'a:hover',
    '#id > a',
  ])('takes %s for a selector', (key) => {
    expect(isSelectorKey(key)).toBe(true);
  });

  it.each([
    'colour',
    '--gap',
    '$gap',
    '#accent',
    'Title',
    'Title > a',
    '[open]',
    'hovered & pressed',
    '@media(w < 600px)',
    '@media (w < 600px)',
    '_',
    '',
  ])('leaves %s alone', (key) => {
    expect(isSelectorKey(key)).toBe(false);
  });
});

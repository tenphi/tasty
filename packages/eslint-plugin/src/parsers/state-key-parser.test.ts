import { describe, it, expect } from 'vitest';
import {
  getStateAtoms,
  isStateNotation,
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
      ['hovered pressed', "Expected '&', '|' or '^' before 'pressed'."],
      ['hovered!pressed', "Expected '&', '|' or '^' before '!pressed'."],
      ['[a][b] & c', "Expected '&', '|' or '^' before '[b] & c'."],
      ['hovered (a)', "Expected '&', '|' or '^' before '(a)'."],
      ['hovered)', "Unexpected ')': nothing opens it."],
      ['hovered ^', "Expected expression after '^' operator."],
      ['a & :is(.a', "Missing closing ')' after ':is('."],
      ['@own(:hover', "Missing closing ')' after '@own('."],
      ['@card(hovered)', "Unexpected '(' after '@card'."],
      [':nth-child()', "Unexpected '(' after ':nth-child'."],
      ['@own(a b)', "Expected '&', '|' or '^' before 'b'."],
    ])('reports %s, which Tasty reads in part', (key, message) => {
      expect(parseStateKey(key).errors).toEqual([{ message }]);
    });

    it.each([
      [':HOVER', "Unknown pseudo-class ':HOVER'. Write it as ':hover'."],
      [':IS(.a)', "Unknown pseudo-class ':IS'. Write it as ':is'."],
      ['@Media(w < 1px)', "Unknown state '@Media()'. Write it as '@media()'."],
    ])('says how to write %s', (key, message) => {
      expect(parseStateKey(key).errors).toEqual([{ message }]);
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

    it('reports a range over a feature its query does not have', () => {
      expect(parseStateKey('@media(1px < widht < 2px)').errors).toHaveLength(1);
      expect(parseStateKey('@(1dppx < resolution < 2dppx)').errors).toEqual([
        {
          message:
            "Unknown feature 'resolution' in a range. Valid: width, height, inline-size, block-size, aspect-ratio (or w, h, is, bs).",
        },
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

    it('reports an operator with no state around it once', () => {
      expect(parseStateKey('|').errors).toEqual([
        { message: "Unexpected token '|'." },
      ]);
      expect(parseStateKey('a & | b').errors).toEqual([
        { message: "Expected expression after '&' operator." },
      ]);
    });

    it.each(['_', '__'])('reports "%s" combined with other states', (key) => {
      expect(parseStateKey(`${key} & hovered`).errors).toHaveLength(1);
      expect(parseStateKey(`${key} | hovered`).errors).toHaveLength(1);
      expect(parseStateKey('hovered | _').errors.length).toBeGreaterThan(0);
      expect(parseStateKey('(_) & focused').errors.length).toBeGreaterThan(0);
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
    '@mobile & hovered',
    '::before',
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

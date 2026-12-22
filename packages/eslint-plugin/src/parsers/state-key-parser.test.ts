import { describe, it, expect } from 'vitest';
import { getStateAtoms, parseStateKey } from './state-key-parser.js';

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

    it('accepts the standalone "_" fallback floor', () => {
      const result = parseStateKey('_');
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

    it('reports "_" combined with other state logic', () => {
      expect(parseStateKey('_ & hovered').errors.length).toBeGreaterThan(0);
      expect(parseStateKey('_ | hovered').errors.length).toBeGreaterThan(0);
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

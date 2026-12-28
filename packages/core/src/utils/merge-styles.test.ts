import type { Styles } from '../styles/types';

import { createRandom } from '../test/state-oracle';

import { mergeStyles } from './merge-styles';
import { resetStyleWarnings } from './warnings';

describe('mergeStyles', () => {
  describe('basic merging (existing behavior)', () => {
    it('should merge flat styles', () => {
      const result = mergeStyles(
        { fill: '#white', padding: '2x' },
        { fill: '#blue', radius: '1r' },
      );
      expect(result).toEqual({
        fill: '#blue',
        padding: '2x',
        radius: '1r',
      });
    });

    it('should handle undefined/null inputs', () => {
      expect(mergeStyles(undefined, { fill: '#blue' })).toEqual({
        fill: '#blue',
      });
      expect(mergeStyles({ fill: '#blue' }, undefined)).toEqual({
        fill: '#blue',
      });
      expect(mergeStyles(null, { fill: '#blue' })).toEqual({
        fill: '#blue',
      });
    });

    it('should merge multiple style objects', () => {
      const result = mergeStyles(
        { fill: '#white' },
        { padding: '2x' },
        { radius: '1r' },
      );
      expect(result).toEqual({
        fill: '#white',
        padding: '2x',
        radius: '1r',
      });
    });

    it('should deep merge sub-element styles', () => {
      const result = mergeStyles(
        { Title: { preset: 'h3', color: '#dark' } } as Styles,
        { Title: { color: '#blue' } } as Styles,
      );
      expect(result).toEqual({
        Title: { preset: 'h3', color: '#blue' },
      });
    });
  });

  describe('sub-element null/undefined/false semantics', () => {
    it('should keep parent sub-element when child is undefined', () => {
      const result = mergeStyles(
        { Title: { preset: 'h3' } } as Styles,
        { Title: undefined } as Styles,
      );
      expect(result).toEqual({
        Title: { preset: 'h3' },
      });
    });

    it('should remove sub-element when child is null (recipe fills in)', () => {
      const result = mergeStyles(
        { Title: { preset: 'h3' } } as Styles,
        { Title: null } as Styles,
      );
      expect(result.Title).toBeUndefined();
      expect('Title' in result).toBe(false);
    });

    it('should delete sub-element when child is false', () => {
      const result = mergeStyles(
        { Title: { preset: 'h3' } } as Styles,
        { Title: false } as Styles,
      );
      expect(result.Title).toBeUndefined();
      expect('Title' in result).toBe(false);
    });
  });

  describe('regular property null/false semantics', () => {
    it('should remove property when child is null', () => {
      const result = mergeStyles({ fill: '#white', padding: '2x' }, {
        fill: null,
      } as Styles);
      expect(result.padding).toBe('2x');
      expect('fill' in result).toBe(false);
    });

    it('should NOT remove property when child is undefined', () => {
      const result = mergeStyles({ fill: '#white', padding: '2x' }, {
        fill: undefined,
      } as Styles);
      expect(result.fill).toBe('#white');
      expect(result.padding).toBe('2x');
    });

    it('should keep false as tombstone value', () => {
      const result = mergeStyles({ fill: '#white' }, { fill: false } as Styles);
      expect(result.fill).toBe(false);
    });
  });

  describe('extend mode — state map without default key', () => {
    const parentStyles: Styles = {
      fill: {
        _: '#white+#primary',
        hovered: '#white+#primary-text',
        pressed: '#white+#primary',
        disabled: '#white+#primary-disabled',
      },
    };

    it('should preserve parent states and append new states', () => {
      const result = mergeStyles(parentStyles, {
        fill: {
          'custom-state': '#custom',
        },
      } as Styles);

      const keys = Object.keys(result.fill as object);
      expect(keys).toEqual([
        '_',
        'hovered',
        'pressed',
        'disabled',
        'custom-state',
      ]);
      expect((result.fill as any)._).toBe('#white+#primary');
      expect((result.fill as any).hovered).toBe('#white+#primary-text');
      expect((result.fill as any).pressed).toBe('#white+#primary');
      expect((result.fill as any).disabled).toBe('#white+#primary-disabled');
      expect((result.fill as any)['custom-state']).toBe('#custom');
    });

    it('should override an existing state in place', () => {
      const result = mergeStyles(parentStyles, {
        fill: {
          disabled: '#gray.20',
        },
      } as Styles);

      const keys = Object.keys(result.fill as object);
      expect(keys).toEqual(['_', 'hovered', 'pressed', 'disabled']);
      expect((result.fill as any).disabled).toBe('#gray.20');
      expect((result.fill as any)._).toBe('#white+#primary');
    });

    it('should read an undefined state as not written', () => {
      expect(
        mergeStyles(parentStyles, { fill: { hovered: undefined } }),
      ).toEqual(parentStyles);
    });

    it('should extend when the default is undefined', () => {
      expect(
        mergeStyles(
          { fill: { _: '#a', hovered: '#b' } },
          { fill: { _: undefined, pressed: '#p' } },
        ).fill,
      ).toEqual({ _: '#a', hovered: '#b', pressed: '#p' });
    });

    it('should not treat inherited child keys as overrides', () => {
      const inherited = vi.fn(() => null);
      const child = Object.assign(
        Object.create({
          get hovered() {
            return inherited();
          },
        }),
        { custom: '#custom' },
      );
      const result = mergeStyles(parentStyles, { fill: child } as Styles);

      expect(inherited).not.toHaveBeenCalled();
      expect((result.fill as any).hovered).toBe('#white+#primary-text');
      expect((result.fill as any).custom).toBe('#custom');
    });

    it('should remove a state with null', () => {
      const result = mergeStyles(parentStyles, {
        fill: {
          pressed: null,
        },
      } as Styles);

      const keys = Object.keys(result.fill as object);
      expect(keys).toEqual(['_', 'hovered', 'disabled']);
      expect((result.fill as any).pressed).toBeUndefined();
    });

    it('should normalize plain string parent to state map', () => {
      const result = mergeStyles({ fill: '#purple' }, {
        fill: {
          hovered: '#blue',
        },
      } as Styles);

      expect(result.fill).toEqual({
        _: '#purple',
        hovered: '#blue',
      });
    });

    it('should handle boolean parent value', () => {
      const result = mergeStyles(
        // eslint-disable-next-line tasty/valid-boolean-property -- any value merges the same way
        { fill: true } as Styles,
        {
          fill: {
            hovered: '#blue',
          },
        } as Styles,
      );

      expect(result.fill).toEqual({
        _: true,
        hovered: '#blue',
      });
    });

    it('should keep a false parent value, so that no recipe fills it in', () => {
      const result = mergeStyles(
        { fill: false } as Styles,
        {
          fill: {
            hovered: '#blue',
          },
        } as Styles,
      );

      expect(result.fill).toEqual({
        _: false,
        hovered: '#blue',
      });
    });

    it('should handle number parent value', () => {
      const result = mergeStyles(
        { opacity: 1 } as Styles,
        {
          opacity: {
            hovered: 0.8,
          },
        } as Styles,
      );

      expect(result.opacity).toEqual({
        _: 1,
        hovered: 0.8,
      });
    });

    it('should handle empty parent state map', () => {
      const result = mergeStyles(
        { fill: {} } as Styles,
        {
          fill: {
            hovered: '#blue',
          },
        } as Styles,
      );

      expect(result.fill).toEqual({ hovered: '#blue' });
    });
  });

  describe('replace mode — state map with default key', () => {
    const parentStyles: Styles = {
      fill: {
        _: '#white+#primary',
        hovered: '#white+#primary-text',
        pressed: '#white+#primary',
        disabled: '#white+#primary-disabled',
      },
    };

    it('should replace all parent states', () => {
      const result = mergeStyles(parentStyles, {
        fill: {
          _: '#red',
          hovered: '#blue',
        },
      } as Styles);

      const keys = Object.keys(result.fill as object);
      expect(keys).toEqual(['_', 'hovered']);
      expect((result.fill as any)._).toBe('#red');
      expect((result.fill as any).hovered).toBe('#blue');
    });

    it('should cherry-pick parent states with @inherit', () => {
      const result = mergeStyles(parentStyles, {
        fill: {
          _: '#red',
          hovered: '#blue',
          disabled: '@inherit',
        },
      } as Styles);

      const keys = Object.keys(result.fill as object);
      expect(keys).toEqual(['_', 'hovered', 'disabled']);
      expect((result.fill as any)._).toBe('#red');
      expect((result.fill as any).hovered).toBe('#blue');
      expect((result.fill as any).disabled).toBe('#white+#primary-disabled');
    });

    it('should replace with a null default, and keep it', () => {
      // It still has to replace what the result merges over: see below.
      expect(
        mergeStyles(parentStyles, { fill: { _: null, pressed: '#p' } }).fill,
      ).toEqual({ _: null, pressed: '#p' });
    });

    it('should strip null entries', () => {
      const result = mergeStyles(parentStyles, {
        fill: {
          _: '#red',
          hovered: '#blue',
          pressed: null,
        },
      } as Styles);

      const keys = Object.keys(result.fill as object);
      expect(keys).toEqual(['_', 'hovered']);
    });

    it('should skip @inherit for non-existent parent key', () => {
      const result = mergeStyles(parentStyles, {
        fill: {
          _: '#red',
          nonexistent: '@inherit',
        },
      } as Styles);

      const keys = Object.keys(result.fill as object);
      expect(keys).toEqual(['_']);
      expect((result.fill as any).nonexistent).toBeUndefined();
    });

    it('should work when parent has no value for the property', () => {
      const result = mergeStyles({ padding: '2x' }, {
        fill: {
          _: '#white',
          hovered: '#blue',
        },
      } as Styles);

      expect(result.fill).toEqual({
        _: '#white',
        hovered: '#blue',
      });
    });
  });

  describe('@inherit — state repositioning (extend mode)', () => {
    const parentStyles: Styles = {
      fill: {
        _: '#white+#primary',
        hovered: '#white+#primary-text',
        pressed: '#white+#primary',
        disabled: '#white+#primary-disabled',
      },
    };

    it('should reposition a parent state to child order', () => {
      const result = mergeStyles(parentStyles, {
        fill: {
          'custom-state': '#custom',
          disabled: '@inherit',
        },
      } as Styles);

      const keys = Object.keys(result.fill as object);
      expect(keys).toEqual([
        '_',
        'hovered',
        'pressed',
        'custom-state',
        'disabled',
      ]);
      expect((result.fill as any).disabled).toBe('#white+#primary-disabled');
      expect((result.fill as any)['custom-state']).toBe('#custom');
    });

    it('should reposition multiple states', () => {
      const result = mergeStyles(parentStyles, {
        fill: {
          'custom-state': '#custom',
          pressed: '@inherit',
          disabled: '@inherit',
        },
      } as Styles);

      const keys = Object.keys(result.fill as object);
      expect(keys).toEqual([
        '_',
        'hovered',
        'custom-state',
        'pressed',
        'disabled',
      ]);
    });

    it('should preserve child declaration order for interleaved new and @inherit entries', () => {
      const result = mergeStyles(parentStyles, {
        fill: {
          newA: '#a',
          pressed: '@inherit',
          newB: '#b',
          disabled: '@inherit',
        },
      } as Styles);

      const keys = Object.keys(result.fill as object);
      expect(keys).toEqual([
        '_',
        'hovered',
        'newA',
        'pressed',
        'newB',
        'disabled',
      ]);
    });

    it('should skip @inherit for non-existent parent key', () => {
      const result = mergeStyles(parentStyles, {
        fill: {
          nonexistent: '@inherit',
        },
      } as Styles);

      const keys = Object.keys(result.fill as object);
      expect(keys).toEqual(['_', 'hovered', 'pressed', 'disabled']);
      expect((result.fill as any).nonexistent).toBeUndefined();
    });
  });

  describe('extend mode within sub-elements', () => {
    it('should extend state maps inside sub-element blocks', () => {
      const result = mergeStyles(
        {
          Icon: {
            color: {
              _: '#gray',
              disabled: '#light-gray',
            },
          },
        } as Styles,
        {
          Icon: {
            color: {
              loading: '#dark-gray',
            },
          },
        } as Styles,
      );

      const iconStyles = result.Icon as any;
      expect(iconStyles.color).toEqual({
        _: '#gray',
        disabled: '#light-gray',
        loading: '#dark-gray',
      });
    });

    it('should resolve @inherit inside a new sub-element (no parent property)', () => {
      const result = mergeStyles({ fill: '#white' }, {
        Icon: {
          color: {
            hovered: '#blue',
          },
        },
      } as Styles);

      const iconStyles = result.Icon as any;
      expect(iconStyles.color).toEqual({ hovered: '#blue' });
    });
  });

  describe('combined extend + @inherit + null', () => {
    it('should handle extend + remove + reposition together', () => {
      const parentStyles: Styles = {
        fill: {
          _: '#white',
          hovered: '#blue',
          pressed: '#green',
          focused: '#purple',
          disabled: '#gray',
        },
      };

      const result = mergeStyles(parentStyles, {
        fill: {
          pressed: null,
          custom: '#custom',
          disabled: '@inherit',
        },
      } as Styles);

      const keys = Object.keys(result.fill as object);
      expect(keys).toEqual(['_', 'hovered', 'focused', 'custom', 'disabled']);
      expect((result.fill as any).pressed).toBeUndefined();
      expect((result.fill as any).disabled).toBe('#gray');
      expect((result.fill as any).custom).toBe('#custom');
    });
  });

  describe('chaining multiple merges', () => {
    it('should support multi-level extension', () => {
      const base: Styles = {
        fill: {
          _: '#white',
          hovered: '#blue',
        },
      };
      const level1: Styles = {
        fill: {
          pressed: '#green',
        },
      } as Styles;
      const level2: Styles = {
        fill: {
          disabled: '#gray',
        },
      } as Styles;

      const result = mergeStyles(base, level1, level2);

      expect(Object.keys(result.fill as object)).toEqual([
        '_',
        'hovered',
        'pressed',
        'disabled',
      ]);
    });

    it('should apply extend-mode map after replace-mode variant', () => {
      const base: Styles = {
        border: 0,
        fill: '#gray',
      };
      const variant: Styles = {
        fill: {
          _: '#white',
          hovered: '#blue',
          disabled: '#light-gray',
        },
        border: {
          _: '#white.2',
          pressed: '#primary-text',
          disabled: '#clear',
        },
      };
      const extensions: Styles = {
        border: {
          'type=primary': '#clear',
        },
      } as Styles;

      const result = mergeStyles(base, variant, extensions);

      expect(Object.keys(result.border as object)).toEqual([
        '_',
        'pressed',
        'disabled',
        'type=primary',
      ]);
      expect((result.border as any)._).toBe('#white.2');
      expect((result.border as any).pressed).toBe('#primary-text');
      expect((result.border as any).disabled).toBe('#clear');
      expect((result.border as any)['type=primary']).toBe('#clear');

      expect(result.fill).toEqual({
        _: '#white',
        hovered: '#blue',
        disabled: '#light-gray',
      });
    });

    it('should support multi-level @inherit chaining', () => {
      const base: Styles = {
        fill: {
          _: '#white',
          hovered: '#blue',
          disabled: '#gray',
        },
      };
      const level1: Styles = {
        fill: {
          pressed: '#green',
          disabled: '@inherit',
        },
      } as Styles;
      const level2: Styles = {
        fill: {
          loading: '#yellow',
          disabled: '@inherit',
        },
      } as Styles;

      const result = mergeStyles(base, level1, level2);

      const keys = Object.keys(result.fill as object);
      expect(keys).toEqual(['_', 'hovered', 'pressed', 'loading', 'disabled']);
      expect((result.fill as any).disabled).toBe('#gray');
    });
  });

  describe('states that find nothing in the parent', () => {
    const base: Styles = { fill: { _: '#a', hovered: '#b', disabled: '#d' } };

    // A wrapper merges its styles with those of the instance before it hands
    // them to the component that has the base.
    it.each<[string, Styles, Styles]>([
      [
        'a removed state',
        { padding: '1x' },
        { fill: { hovered: null, pressed: '#p' } },
      ],
      [
        'a removed state beside another one',
        { fill: { focused: '#f' } },
        { fill: { hovered: null } },
      ],
      [
        'a state that both change',
        { fill: { hovered: '#x' } },
        { fill: { hovered: null } },
      ],
      [
        'a picked state',
        { padding: '1x' },
        { fill: { _: '#c', disabled: '@inherit' } },
      ],
      [
        'a moved state',
        { fill: { focused: '#f' } },
        { fill: { loading: '#l', hovered: '@inherit' } },
      ],
      [
        'a map with a null default',
        { fill: '#x' },
        { fill: { _: null, hovered: '#h' } },
      ],
      [
        'a map after a null default',
        { fill: { _: null, hovered: '#h' } },
        { fill: { pressed: '#p' } },
      ],
      ['an undefined default', { fill: '#x' }, { fill: { _: undefined } }],
    ])('should merge in any grouping: %s', (_name, wrapper, own) => {
      const entries = (styles: Styles) =>
        Object.entries(styles.fill as Record<string, unknown>);

      expect(entries(mergeStyles(base, mergeStyles(wrapper, own)))).toEqual(
        entries(mergeStyles(base, wrapper, own)),
      );
    });

    it('should drop them from `@keyframes` and the like', () => {
      const pulse = { from: { opacity: 0 } };

      expect(
        mergeStyles({}, { '@keyframes': { pulse, fade: null } } as Styles),
      ).toEqual({ '@keyframes': { pulse } });
    });

    it('should warn about an @inherit only when nothing can have it', () => {
      vi.stubEnv('NODE_ENV', 'development');
      resetStyleWarnings();
      const warn = vi.spyOn(console, 'warn').mockReturnValue();

      mergeStyles({ padding: '1x' }, { fill: { pressed: '@inherit' } });
      mergeStyles({ fill: { focused: '#f' } }, { fill: { x: '@inherit' } });
      expect(warn).not.toHaveBeenCalled();

      mergeStyles(base, { fill: { pressed: '@inherit' } });
      mergeStyles(
        base,
        { fill: { hovered: null } },
        {
          fill: { hovered: '@inherit' },
        },
      );
      expect(warn.mock.calls).toEqual([
        [expect.stringContaining('The state "pressed" of "fill" has')],
        [expect.stringContaining('The state "hovered" of "fill" has')],
      ]);

      warn.mockRestore();
      vi.unstubAllEnvs();
    });
  });

  it('should merge in any grouping', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    const random = createRandom(7);
    const pick = <T>(items: T[]): T =>
      items[Math.floor(random() * items.length)];
    const value = (): unknown =>
      pick([
        undefined,
        null,
        false,
        '#a',
        '#b',
        ...Array.from({ length: 4 }, () =>
          Object.fromEntries(
            Array.from({ length: 1 + Math.floor(random() * 3) }, () => [
              pick(['_', '__', 'x', 'y', 'z']),
              pick([null, false, '#c', '#d', '@inherit']),
            ]),
          ),
        ),
      ]);
    const level = () => ({ fill: value(), color: value() });
    const layer = (): Styles =>
      ({
        ...level(),
        Title: pick([undefined, null, false, level(), level(), level()]),
      }) as Styles;
    // The order of the states matters, which `toEqual()` doesn't see. The order
    // of the styles doesn't.
    const text = (...layers: Styles[]) => {
      const { fill, color, Title } = mergeStyles(...layers);
      const title = Title as Styles | undefined;
      return JSON.stringify([fill, color, title && [title.fill, title.color]]);
    };

    for (let i = 0; i < 3000; i++) {
      const [a, b, c, d] = [layer(), layer(), layer(), layer()];
      resetStyleWarnings();
      warn.mockClear();
      const all = text(a, b, c, d);
      // An `'@inherit'` for a state that isn't there is a mistake. It keeps the
      // place for a value that comes later, if that is merged in first.
      const isMistake = warn.mock.calls.length > 0;

      for (const grouped of [
        text(a, mergeStyles(mergeStyles(b, c), d)),
        text(a, mergeStyles(b, mergeStyles(c, d))),
        text(a, b, mergeStyles(undefined, c, d)),
        text(mergeStyles(a, b), mergeStyles(c, d)),
      ]) {
        if (isMistake) expect(JSON.parse(grouped)).toEqual(JSON.parse(all));
        else expect(grouped).toBe(all);
      }
    }

    warn.mockRestore();
    vi.unstubAllEnvs();
  });

  it('should keep what null removes inside of a sub-element', () => {
    const base: Styles = {
      Title: { color: '#t', order: 1, Icon: { color: '#i', order: 2 } },
    };
    const Icon = mergeStyles({ gap: '1x' }, { color: null });
    const Title = mergeStyles({ Icon, gap: '2x' }, { color: null });
    const expected = { order: 1, gap: '2x', Icon: { order: 2, gap: '1x' } };

    expect(mergeStyles(base, { Title })).toEqual({ Title: expected });
    // The first object keeps its sub-elements, and a later one adds to them.
    expect(
      mergeStyles(base, mergeStyles({ Title }, { Title: { padding: '3x' } })),
    ).toEqual({ Title: { ...expected, padding: '3x' } });
  });

  it('should forget in a copy what null removes', () => {
    const styles = mergeStyles({ padding: '1x' }, { border: null });

    expect(styles).toEqual({ padding: '1x' });
    expect(mergeStyles({ border: true }, styles)).toEqual({ padding: '1x' });
    expect(mergeStyles({ border: true }, { ...styles })).toEqual({
      border: true,
      padding: '1x',
    });
  });

  it('should not mix up a merge with one that a getter runs in it', () => {
    const lazy: Styles = {
      border: null,
      get Title() {
        return mergeStyles({ gap: '1x' }, { color: null });
      },
    };
    const base: Styles = { border: true, color: '#c', Title: { color: '#t' } };

    for (const merged of [
      mergeStyles(lazy, { padding: '1x' }),
      mergeStyles({ padding: '1x' }, lazy),
    ]) {
      expect(mergeStyles(base, merged)).toEqual({
        color: '#c',
        padding: '1x',
        Title: { gap: '1x' },
      });
    }
  });

  it('should give a value that replaces a null its own place', () => {
    const change = { fill: { pressed: '#p', hovered: '#q' } };

    expect(
      JSON.stringify(mergeStyles({ fill: { hovered: null } }, change)),
    ).toBe(JSON.stringify(change));
  });

  it('should not grow when its result is merged again and again', () => {
    const states = [
      { a: null, b: '#1' },
      { a: '#2', b: null },
      { a: '@inherit', b: '#3' },
    ];
    let styles: Styles = {};
    for (let i = 0; i < 9999; i++) {
      styles = mergeStyles(styles, {
        fill: states[i % 3],
        Title: i % 2 ? null : { gap: '1x' },
        border: null,
      });
    }
    const read = vi.fn(() => '#0');
    const fill = Object.defineProperty({ _: '#0', b: '#0' }, 'a', {
      enumerable: true,
      get: read,
    });

    expect(mergeStyles({ fill, border: true }, styles)).toEqual({
      fill: { _: '#0', a: '#2', b: '#3' },
      Title: { gap: '1x' },
    });
    // Each layer of styles would copy the map once more.
    expect(read.mock.calls.length).toBeLessThan(5);
  });

  it('should merge the styles of an element inside a sub-element', () => {
    expect(
      mergeStyles(
        { Icon: { Mark: { color: { _: '#a', hovered: '#b' }, fill: '#f' } } },
        { Icon: { Mark: { color: { hovered: '#c' } } } },
      ),
    ).toEqual({
      Icon: { Mark: { color: { _: '#a', hovered: '#c' }, fill: '#f' } },
    });
  });

  describe('replace mode within sub-elements', () => {
    it('should replace state maps inside sub-element blocks', () => {
      const result = mergeStyles(
        {
          Icon: {
            color: {
              _: '#gray',
              disabled: '#light-gray',
              hovered: '#dark-gray',
            },
          },
        } as Styles,
        {
          Icon: {
            color: {
              _: '#blue',
              disabled: '@inherit',
            },
          },
        } as Styles,
      );

      const iconStyles = result.Icon as any;
      expect(iconStyles.color).toEqual({
        _: '#blue',
        disabled: '#light-gray',
      });
    });
  });

  // The same extension gives the same result wherever it is.
  describe.each<[string, (styles: Styles) => Styles]>([
    ['the root', (styles) => styles],
    ['a sub-element', (styles) => ({ Title: styles })],
    ['a sub-element of a sub-element', (Icon) => ({ Title: { Icon } })],
    ['three levels', (Dot) => ({ Title: { Icon: { Dot } } })],
    ['a selector key', (styles) => ({ '&::before': styles })],
    [
      'a selector key of a sub-element',
      (styles) => ({ Title: { '&::before': styles } }),
    ],
  ])('at %s', (_name, nest) => {
    const parent: Styles = {
      color: { _: '#a', hovered: '#b' },
      order: 1,
      Mark: { order: 2 },
    };

    it.each<[string, Styles, Styles]>([
      [
        'extends a map without `_`',
        { color: { hovered: '#c', pressed: '#d' } },
        { ...parent, color: { _: '#a', hovered: '#c', pressed: '#d' } },
      ],
      [
        'extends a plain value',
        { order: { pressed: 3 } },
        { ...parent, order: { _: 1, pressed: 3 } },
      ],
      [
        'replaces a map with `_`',
        { color: { _: '#c' } },
        { ...parent, color: { _: '#c' } },
      ],
      [
        'takes a state with `@inherit`',
        { color: { _: '#c', hovered: '@inherit' } },
        { ...parent, color: { _: '#c', hovered: '#b' } },
      ],
      [
        'removes a state with `null`',
        { color: { hovered: null } },
        { ...parent, color: { _: '#a' } },
      ],
      [
        'removes a style with `null`',
        { color: null } as unknown as Styles,
        { order: 1, Mark: { order: 2 } },
      ],
      [
        'keeps `false`',
        { color: false },
        { color: false, order: 1, Mark: { order: 2 } },
      ],
      ['keeps a style that is `undefined`', { color: undefined }, parent],
      [
        'keeps a sub-element that is `undefined`',
        { Mark: undefined } as unknown as Styles,
        parent,
      ],
      [
        'removes a sub-element with `false`',
        { Mark: false },
        { color: { _: '#a', hovered: '#b' }, order: 1 },
      ],
      [
        'removes a sub-element with `null`',
        { Mark: null } as unknown as Styles,
        { color: { _: '#a', hovered: '#b' }, order: 1 },
      ],
      [
        // The `null` stays: a wrapped component can have the state.
        'adds a sub-element',
        { New: { order: { hovered: 5, pressed: null } } },
        { ...parent, New: { order: { hovered: 5, pressed: null } } },
      ],
    ])('%s', (_case, child, expected) => {
      const before = structuredClone(parent);

      expect(mergeStyles(nest(parent), nest(child))).toStrictEqual(
        nest(expected),
      );
      expect(mergeStyles({}, nest(parent), nest(child))).toStrictEqual(
        nest(expected),
      );
      expect(parent).toEqual(before);
    });
  });
});

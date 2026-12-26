import type { Styles } from '../styles/types';
import { renderStyles } from '../pipeline';

import { mergeStyles } from './merge-styles';
import { readStateMap } from './read-state-map';
import { hasDefaultState } from './state-map';
import { resetStyleWarnings } from './warnings';

describe('hasDefaultState', () => {
  it.each([
    [{ _: 'a' }, true],
    [{ '': 'a' }, true],
    [{ __: 'a' }, false],
    [{ hovered: 'a' }, false],
  ])('%o: %s', (map, expected) => {
    expect(hasDefaultState(map)).toBe(expected);
  });
});

describe('readStateMap', () => {
  it('returns a map without `""` as it is', () => {
    const map = { __: 'a', _: 'b', hovered: 'c' };

    expect(readStateMap(map, 'fill')).toBe(map);
  });

  it('renames both keys of Tasty 3 and keeps the order', () => {
    const map = { _: 'floor', hovered: 'state', '': 'default' };

    expect(Object.entries(readStateMap(map, 'fill'))).toEqual([
      ['__', 'floor'],
      ['hovered', 'state'],
      ['_', 'default'],
    ]);
    expect(map).toEqual({ _: 'floor', hovered: 'state', '': 'default' });
  });

  it('keeps a floor that has the new key already', () => {
    expect(readStateMap({ __: 'floor', '': 'default' }, 'fill')).toEqual({
      __: 'floor',
      _: 'default',
    });
  });
});

describe('styles with the keys of Tasty 3', () => {
  const OLD: Record<string, string> = { _: 'gray', '': 'red', hovered: 'blue' };
  const NEW = { __: 'gray', _: 'red', hovered: 'blue' };

  it('render as the same styles with the new keys', () => {
    expect(renderStyles({ color: OLD, Label: { color: OLD } }, '.t')).toEqual(
      renderStyles({ color: NEW, Label: { color: NEW } }, '.t'),
    );
  });

  it.each<[string, unknown, unknown, unknown]>([
    [
      'an old override replaces a new map',
      NEW,
      { '': 'black', pressed: 'white' },
      { _: 'black', pressed: 'white' },
    ],
    [
      'an old map is extended by a new override',
      OLD,
      { pressed: 'white' },
      { ...NEW, pressed: 'white' },
    ],
    [
      '`@inherit` finds an old value by its new key',
      OLD,
      { _: '@inherit', pressed: 'white' },
      { _: 'red', pressed: 'white' },
    ],
    [
      '`@inherit` finds a new value by its old key',
      NEW,
      { '': '@inherit', _: '@inherit' },
      { _: 'red', __: 'gray' },
    ],
    ['an old map without a parent', undefined, OLD, NEW],
  ])('merge: %s', (_, parent, child, expected) => {
    const merged = mergeStyles(
      { fill: parent, Label: { fill: parent } } as Styles,
      { fill: child, Label: { fill: child } } as Styles,
    );

    expect(merged).toEqual({ fill: expected, Label: { fill: expected } });
  });

  describe('warn', () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      resetStyleWarnings();
      warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    });

    afterEach(() => {
      vi.unstubAllEnvs();
      warn.mockRestore();
      resetStyleWarnings();
    });

    it('once for the page, with the first style and the command', () => {
      vi.stubEnv('NODE_ENV', 'development');

      renderStyles({ color: OLD }, '.t');
      renderStyles({ fill: OLD }, '.t');
      mergeStyles({ border: 'red' }, { border: OLD } as Styles);

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toMatch(
        /"color".*`npx tastyle migrate`.*package/,
      );
      expect(warn.mock.calls[0][1]).toBe(OLD);
    });

    it('also from a merge', () => {
      vi.stubEnv('NODE_ENV', 'development');

      mergeStyles({ border: 'red' }, { border: OLD } as Styles);

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('"border"');
    });

    it.each(['test', 'production'])('not with NODE_ENV=%s', (mode) => {
      vi.stubEnv('NODE_ENV', mode);

      renderStyles({ color: OLD }, '.t');
      mergeStyles({ border: 'red' }, { border: OLD } as Styles);

      expect(warn).not.toHaveBeenCalled();
    });

    it('not about the new keys', () => {
      vi.stubEnv('NODE_ENV', 'development');

      renderStyles({ color: NEW }, '.t');

      expect(warn).not.toHaveBeenCalled();
    });
  });
});

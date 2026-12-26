/**
 * Keyframes names are case-sensitive: `fadeIn` has to reach the stylesheet as
 * `fadeIn` to match `@keyframes fadeIn`, and the local keyframes renaming looks
 * it up under its authored name.
 */
import { renderStyles } from '../pipeline';
import type { Styles } from './types';

import { scanAnimationNames } from './animation';

function declarations(styles: Styles): string[] {
  return renderStyles(styles, '.t').map((rule) => rule.declarations);
}

describe('animation names', () => {
  describe('scanAnimationNames', () => {
    it('finds the name of each item', () => {
      expect(scanAnimationNames('animation', 'fadeIn 1s, 2s slideUp')).toEqual([
        'fadeIn',
        'slideUp',
      ]);
    });

    it('takes only the first name of an item', () => {
      expect(scanAnimationNames('animation', 'fade 1s other, spin')).toEqual([
        'fade',
        'spin',
      ]);
    });

    it('skips an item without a name', () => {
      expect(scanAnimationNames('animation', 'none, 1s ease-in, spin')).toEqual(
        ['spin'],
      );
    });

    it('keeps commas inside functions in their item', () => {
      expect(scanAnimationNames('animation', '1s steps(4, end) spin')).toEqual([
        'spin',
      ]);
      expect(
        scanAnimationNames(
          'animation',
          '1s cubic-bezier(0.1, 0.7, 1, 0.1) fade, x 1s',
        ),
      ).toEqual(['fade', 'x']);
    });

    it('skips numbers, keywords in any case, strings and custom properties', () => {
      expect(
        scanAnimationNames(
          'animation',
          '-1s .5s 2 INFINITE Alternate "quoted" $dur',
        ),
      ).toEqual([]);
    });

    it('skips only `none` and the CSS-wide keywords in `animation-name`', () => {
      expect(
        scanAnimationNames(
          'animation-name',
          'Reverse, infinite, None, Inherit, ease-in, revert-layer',
        ),
      ).toEqual(['Reverse', 'infinite', 'ease-in']);
    });

    it('accepts dashed and vendor-style identifiers', () => {
      expect(
        scanAnimationNames('animation', '--brand-in 1s, -x-pulse 2s'),
      ).toEqual(['--brand-in', '-x-pulse']);
    });
  });

  describe('rendered CSS', () => {
    it('keeps the case of a camelCase name', () => {
      expect(
        declarations({ animation: 'fadeIn 1s', animationName: 'slideUp' }),
      ).toEqual(['animation: fadeIn 1s; animation-name: slideUp;']);
    });

    it('keeps the case per item in a list', () => {
      // `Spin` and `spin` are different keyframes.
      expect(
        declarations({ animationName: 'fadeIn, none, Spin, spin' }),
      ).toEqual(['animation-name: fadeIn, none, Spin, spin;']);
    });

    it('keeps the case of a name that is a keyword of another property', () => {
      expect(
        declarations({ animation: 'Stretch 1s', animationName: 'Highlight' }),
      ).toEqual(['animation: Stretch 1s; animation-name: Highlight;']);
    });

    it('still resolves the rest of the value', () => {
      expect(
        declarations({ animation: 'fadeIn $duration STEPS(4, end) 2S' }),
      ).toEqual(['animation: fadeIn var(--duration) steps(4, end) 2s;']);
    });

    it('keeps the case in every state', () => {
      expect(
        declarations({
          animation: { _: 'fadeIn 1s', hovered: 'fadeOut 1s' },
        }).join(' '),
      ).toMatch(/fadeIn 1s;.*fadeOut 1s;/);
    });

    it('leaves a keyword as written, which CSS reads in any case', () => {
      expect(declarations({ animation: 'fadeIn 1s INFINITE' })).toEqual([
        'animation: fadeIn 1s INFINITE;',
      ]);
    });
  });
});

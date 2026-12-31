import { computeStyles } from '../compute-styles';

import { hashString } from './hash';

describe('hashString', () => {
  it('tells lengths apart', () => {
    // In djb2, `2rem` and `40em` have the same hash.
    const units = ['px', 'rem', 'em', '%', 'vw', 'vh', 'ch', 'x', 'r', 'bw'];
    const keys = units.flatMap((unit) =>
      Array.from({ length: 200 }, (_, n) => `width:"${n}${unit}"`),
    );

    expect(new Set(keys.map(hashString)).size).toBe(keys.length);
  });

  it('gives two sizes two class names', () => {
    expect(computeStyles({ width: '2rem' }).className).not.toBe(
      computeStyles({ width: '40em' }).className,
    );
  });
});

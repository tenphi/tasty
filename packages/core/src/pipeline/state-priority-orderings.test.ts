import type { OracleMap } from '../test/state-oracle';
import { permutations } from '../test/state-oracle';
import { checkPriority, describeStatePriority } from '../test/state-priority';

describeStatePriority(() => {
  describe('every ordering of the same keys', () => {
    // Values chosen so reorderings create every kind of coincidence: keys
    // equal to the default, to each other, and to nothing.
    const ENTRIES: [string, string][] = [
      ['alpha', '2'],
      ['beta', '1'],
      ['alpha & gamma', '3'],
      ['!d', '2'],
      ['theme=dark & beta', '4'],
    ];

    const maps = permutations(ENTRIES).map((entries): OracleMap => ({
      '': '1',
      ...Object.fromEntries(entries),
    }));

    // All orderings are mounted at once: the runtime and SSR paths allocate
    // one class per distinct style, so an order-insensitive cache key would
    // make every ordering render the first one's rules.
    it.each(['pipeline', 'runtime', 'ssr'] as const)('%s', (path) => {
      expect(checkPriority(maps, { path })).toEqual([]);
    });

    it.each(['pipeline', 'runtime', 'ssr'] as const)(
      '%s, in a sub-element',
      (path) => {
        expect(checkPriority(maps, { path, subElement: true })).toEqual([]);
      },
    );
  });
});

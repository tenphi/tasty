import { createRandom, randomStateMap } from '../test/state-oracle';
import type { SiblingStyles } from '../test/state-priority';
import {
  ALL_ATOMS,
  MOD_ATOMS,
  checkSiblings,
  describeStatePriority,
} from '../test/state-priority';

describeStatePriority(() => {
  // Hundreds of maps per test: the time scales with the machine, and CI
  // runners are several times slower than a laptop.
  describe('random maps', { timeout: 30_000 }, () => {
    // Two maps on styles one handler reads. Most have no default, so each
    // leaves states unset that the other sets. Some have a `__` floor: where
    // both styles have one, two rules can share a selector with a rule that
    // carries a floor between them (issue #561).
    function randomSiblings(
      seed: number,
      count: number,
      operators: boolean,
    ): SiblingStyles[] {
      const random = createRandom(seed);
      const map = () =>
        randomStateMap(random, {
          atoms: operators ? ALL_ATOMS : MOD_ATOMS,
          maxKeys: operators ? 3 : 4,
          values: ['1', '2', '3', null],
          operators,
          defaultChance: 0.25,
          floorChance: 0.4,
        });
      return Array.from({ length: count }, () => [map(), map()]);
    }

    it.each([41, 42, 43])(
      'two styles of one handler resolve independently, seed %i',
      (seed) => {
        const pairs = [
          ...randomSiblings(seed, 80, false),
          ...randomSiblings(seed + 100, 50, true),
        ];
        expect(checkSiblings(pairs, 'pipeline')).toEqual([]);
      },
    );

    it('two styles of one handler resolve independently at runtime', () => {
      const pairs = [
        ...randomSiblings(51, 40, false),
        ...randomSiblings(52, 30, true),
      ];
      expect(checkSiblings(pairs, 'runtime')).toEqual([]);
    });
  });
});

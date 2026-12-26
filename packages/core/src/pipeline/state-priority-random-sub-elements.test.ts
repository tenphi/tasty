import {
  checkPriority,
  describeStatePriority,
  randomMaps,
} from '../test/state-priority';

describeStatePriority(() => {
  // Hundreds of maps per test: the time scales with the machine, and CI
  // runners are several times slower than a laptop.
  describe('random maps', { timeout: 30_000 }, () => {
    it.each([31, 32])('in a sub-element, seed %i', (seed) => {
      const maps = [
        ...randomMaps(seed, 40, false, ['@own(epsilon)']),
        ...randomMaps(seed + 100, 40, true, ['@own(epsilon)']),
      ];
      expect(
        checkPriority(maps, { path: 'pipeline', subElement: true }),
      ).toEqual([]);
    });
  });
});

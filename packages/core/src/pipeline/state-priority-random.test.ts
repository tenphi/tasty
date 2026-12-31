import { SELECTOR_ATOMS } from '../test/state-oracle';
import {
  MOD_ATOMS,
  STARTING_ATOMS,
  VALUE_ATOMS,
  checkPriority,
  describeStatePriority,
  randomMaps,
} from '../test/state-priority';

describeStatePriority(() => {
  // Hundreds of maps per test: the time scales with the machine, and CI
  // runners are several times slower than a laptop.
  describe('random maps', { timeout: 30_000 }, () => {
    // `&`-only maps over boolean modifiers: the shape most maps are written
    // in, and the one don't-care extraction and same-value merging act on.
    it.each([1, 2, 3, 4])('`&` of modifiers, seed %i', (seed) => {
      expect(
        checkPriority(randomMaps(seed, 150, false), { path: 'pipeline' }),
      ).toEqual([]);
    });

    // Every operator and every kind of atom in the vocabulary.
    it.each([11, 12, 13, 14, 15, 16])(
      'any operator and atom, seed %i',
      (seed) => {
        expect(
          checkPriority(randomMaps(seed, 100, true), { path: 'pipeline' }),
        ).toEqual([]);
      },
    );

    it.each([17, 18, 19])('values of one attribute, seed %i', (seed) => {
      expect(
        checkPriority(randomMaps(seed, 150, true, [], VALUE_ATOMS), {
          path: 'pipeline',
        }),
      ).toEqual([]);
    });

    it.each([31, 32, 33])('`@starting`, seed %i', (seed) => {
      expect(
        checkPriority(randomMaps(seed, 150, true, [], STARTING_ATOMS), {
          path: 'pipeline',
        }),
      ).toEqual([]);
    });

    it.each([41, 42])('a tag or a combinator in `:is()`, seed %i', (seed) => {
      const atoms = [...MOD_ATOMS, ...Object.keys(SELECTOR_ATOMS)];
      expect(
        checkPriority(randomMaps(seed, 150, true, [], atoms), {
          path: 'pipeline',
        }),
      ).toEqual([]);
    });

    it('the runtime path agrees with the oracle', () => {
      const maps = [
        ...randomMaps(21, 60, false),
        ...randomMaps(22, 60, true),
        ...randomMaps(23, 60, true, [], VALUE_ATOMS),
      ];
      expect(checkPriority(maps, { path: 'runtime' })).toEqual([]);
    });
  });
});

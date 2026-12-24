/**
 * Proves that the check can fail: puts one fault at a time into the current
 * build, compares it with the build as it is, and expects a difference in
 * every output that the fault reaches.
 */
import { checkChanges } from './apply-changes.mjs';
import { readCorpora } from './corpus.mjs';
import { withChange, withTwoCores } from './faults.mjs';
import { Report } from './report.mjs';
import { current } from './sides.mjs';

const FAULTS = [
  {
    name: 'a changed CSS value',
    side: withChange(current, '"solid"', '"dotted"'),
    halves: ['node', 'chromium'],
    // A hydrated class writes no CSS.
    outOfReach: ['warnings', 'Chromium, hydrated', 'Chromium, warnings'],
  },
  {
    name: 'changed class names',
    side: withChange(current, 'hash = 0x811c9dc5', 'hash = 0x811c9dc6'),
    halves: ['node', 'chromium'],
    // Rules have no class yet, and `tastyStatic()` makes its own names.
    outOfReach: [
      'rules',
      'tastyStatic, file mode',
      'tastyStatic, inject mode',
      'warnings',
      'Chromium, warnings',
    ],
  },
  {
    name: 'two copies of core',
    side: withTwoCores(current),
    halves: ['node'],
    // These use one entry of the package, so one copy.
    outOfReach: [
      'rules',
      'inline CSS',
      'Server Components',
      'tastyStatic, file mode',
      'tastyStatic, inject mode',
    ],
  },
];

/** The smallest part of the corpora that still fills every output. */
function readSmallCorpora() {
  const corpora = readCorpora();
  const find = (wanted) => corpora.find(({ name }) => name === wanted);
  // Its tokens have states, which a second copy of core doesn't know.
  const { configure } = find('playground');
  const { configs } = find('tests');
  return [{ ...find('docs'), configure, configs }];
}

/** Resolves with `false` when a half misses a fault. */
export async function runSelfTest(halves) {
  const corpora = readSmallCorpora();
  let passed = true;

  for (const fault of FAULTS) {
    checkChanges(fault.side);
    for (const [half, run] of Object.entries(halves)) {
      if (!fault.halves.includes(half)) continue;

      const sides = [current, fault.side];
      const report = new Report(sides);
      await run(sides, corpora, report);

      const missed = report.outputs.filter(
        ({ name, differences }) =>
          differences.length === 0 && !fault.outOfReach.includes(name),
      );
      if (missed.length > 0) passed = false;
      console.log(
        `${half}: ${fault.name}:`,
        missed.length > 0
          ? `MISSED in ${missed.map(({ name }) => name).join('; ')}`
          : `noticed, ${report.differences} differences`,
      );
    }
  }

  return passed;
}

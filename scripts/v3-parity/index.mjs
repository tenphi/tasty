#!/usr/bin/env node
/**
 * Compares what the build in this repository renders with what the published
 * 3.27.1 renders. README.md says what that proves.
 *
 *   pnpm check:v3-parity [--only node|chromium] [--corpus <file>] [--self-test]
 *
 * - `--only`: run one half. The Chromium half needs the browser that
 *   `pnpm test:setup` downloads.
 * - `--corpus`: compare one more corpus, such as one that can't be in this
 *   repository. Can be repeated.
 * - `--self-test`: put faults into the build, and check that they are noticed.
 *
 * Exits with 1 when a text differs, or when the self-test misses a fault.
 */
import { parseArgs } from 'node:util';
import { runChromium } from './chromium/run.mjs';
import { readCorpora } from './corpus.mjs';
import { runNode } from './node/run.mjs';
import { Report } from './report.mjs';
import { runSelfTest } from './self-test.mjs';
import { checkSides, current, published } from './sides.mjs';

const HALVES = { node: runNode, chromium: runChromium };

const { values: options } = parseArgs({
  options: {
    only: { type: 'string' },
    corpus: { type: 'string', multiple: true, default: [] },
    'self-test': { type: 'boolean', default: false },
  },
});

function selectHalves() {
  if (!options.only) return HALVES;
  if (!Object.hasOwn(HALVES, options.only)) {
    throw new Error(`--only takes ${Object.keys(HALVES).join(' or ')}.`);
  }
  return { [options.only]: HALVES[options.only] };
}

async function compareBuilds(halves) {
  const sides = [published, current];
  const corpora = readCorpora(options.corpus);
  const report = new Report(sides);

  for (const run of Object.values(halves)) await run(sides, corpora, report);

  report.print();
  return report.differences === 0;
}

const startTime = performance.now();
const halves = selectHalves();
checkSides();

const passed = options['self-test']
  ? await runSelfTest(halves)
  : await compareBuilds(halves);

const seconds = ((performance.now() - startTime) / 1000).toFixed(1);
console.log(`\n${passed ? 'Passed' : 'Failed'} in ${seconds} s.`);
process.exitCode = passed ? 0 : 1;

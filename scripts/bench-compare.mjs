#!/usr/bin/env node
/**
 * Runs the performance benchmarks on a base commit and on the working tree,
 * one after the other, and prints how each case moved:
 *
 *   pnpm bench:compare [--base <ref>] [--suites node,overhead,...]
 *     [--rounds 2] [--threshold 10] [--chromium <path>]
 *
 * - `--base`: the commit to compare with. Default: where the branch left
 *   `origin/main`. It is checked out once into a worktree in the system's
 *   temporary folder, with its own install, and reused by later runs.
 * - `--suites`: `node` (`pnpm bench`) and the production browser suites
 *   `overhead`, `injection`, `interaction` and `tree` (`pnpm bench:<suite>`).
 *   Default: all five.
 * - `--rounds`: how many times each side runs. Rounds alternate which side
 *   goes first, and each case keeps the median of its rounds.
 * - `--threshold`: the slowdown, in percent of ops/sec, that counts as a
 *   regression. Default 10: the cold pipeline cases move 10–16% between runs
 *   of the same code (packages/tastyle/docs/runtime-benchmarks.md).
 * - `--chromium`: a Chromium to run the browser suites in, when the one
 *   `pnpm test:setup` downloads is not installed.
 *
 * Writes `report.md` next to the raw results and prints it. Exits with 1 when
 * a case is slower than the threshold, when a run failed, or when no case ran
 * on both sides. A failed run still counts the cases that finished: the table
 * marks every case with fewer rounds than asked, and lists the failures.
 * Only a case that runs the code you changed counts: on a shared or virtual
 * machine, identical code moves by 5–10% between runs. Read a Tasty case
 * against the raw case its suite pairs it with, from the same run.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';

// By file name: the two sides can keep the files in different folders.
const SUITES = {
  node: ['--project', 'node (bench)'],
  overhead: ['tasty-overhead.bench.tsx'],
  injection: ['tasty-injection.bench.ts'],
  interaction: ['tasty-interaction.bench.tsx'],
  tree: ['tasty-tree.bench.tsx'],
};
const BROWSER_CONFIG = 'vitest.production-browser-bench.config.ts';

const { values } = parseArgs({
  options: {
    base: { type: 'string' },
    suites: { type: 'string', default: Object.keys(SUITES).join(',') },
    rounds: { type: 'string', default: '2' },
    threshold: { type: 'string', default: '10' },
    chromium: { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false },
  },
});
if (values.help) {
  console.log(
    'Usage: pnpm bench:compare [--base <ref>] [--suites node,overhead,injection,interaction,tree] [--rounds 2] [--threshold 10] [--chromium <path>]',
  );
  process.exit(0);
}

const root = resolve(import.meta.dirname, '..');
const suites = values.suites.split(',').filter(Boolean);
for (const suite of suites) {
  if (!(suite in SUITES)) {
    console.error(
      `Unknown suite "${suite}". Known: ${Object.keys(SUITES).join(', ')}`,
    );
    process.exit(2);
  }
}
const rounds = Number(values.rounds);
if (rounds % 2) {
  console.warn(
    'An odd number of rounds lets one side go first more often, which favors it by a few percent.',
  );
}
const threshold = Number(values.threshold);

const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

const baseSha = git(
  'rev-parse',
  values.base ?? git('merge-base', 'HEAD', 'origin/main'),
);
const baseDir = join(tmpdir(), 'tasty-bench-base', baseSha.slice(0, 12));
const out = join(
  tmpdir(),
  'tasty-bench-compare',
  `${baseSha.slice(0, 12)}-${Date.now()}`,
);
mkdirSync(out, { recursive: true });

function run(cmd, args, cwd, log, env) {
  const result = spawnSync(cmd, args, {
    cwd,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    maxBuffer: 64 << 20,
  });
  writeFileSync(
    log,
    `$ ${cmd} ${args.join(' ')}\n${result.stdout}${result.stderr}\nexit ${result.status}\n`,
    { flag: 'a' },
  );
  return result.status === 0;
}

// The base: a worktree with its own install, kept for the next run.
if (!existsSync(join(baseDir, 'node_modules'))) {
  git('worktree', 'prune');
  if (!existsSync(baseDir)) {
    git('worktree', 'add', '--detach', baseDir, baseSha);
  }
  console.log(`Installing the base (${baseSha.slice(0, 7)}) in ${baseDir}`);
  if (
    !run(
      'pnpm',
      ['install', '--frozen-lockfile', '--prefer-offline'],
      baseDir,
      join(out, 'install.log'),
    )
  ) {
    console.error(`Install failed: see ${join(out, 'install.log')}`);
    process.exit(2);
  }
}

/** The browser config, pointed at `--chromium` when one is given. */
function browserConfig(dir, side) {
  if (!values.chromium) return BROWSER_CONFIG;
  const config = join(out, `${side}.bench-config.mjs`);
  const provider = join(
    dir,
    'node_modules/@vitest/browser-playwright/dist/index.js',
  );
  writeFileSync(
    config,
    `import base from ${JSON.stringify(join(dir, BROWSER_CONFIG))};
import { playwright } from ${JSON.stringify(provider)};

export default {
  ...base,
  root: ${JSON.stringify(dir)},
  test: {
    ...base.test,
    browser: {
      ...base.test.browser,
      provider: playwright({
        launchOptions: { executablePath: ${JSON.stringify(resolve(values.chromium))} },
      }),
    },
  },
};
`,
  );
  return config;
}

const sides = { base: baseDir, change: root };

/**
 * ops/sec of every case of one run, by `file > test > case`, and the tests
 * that failed in it. A failed test can still leave the report with the
 * results of every other test in the run.
 */
function readResults(file, dir) {
  const results = new Map();
  const failures = [];
  const report = JSON.parse(readFileSync(file, 'utf8'));
  // Vitest reports resolved paths, and the base's folder can sit behind a
  // link (macOS's temporary folder is `/var`, a link to `/private/var`).
  const root = realpathSync(dir);
  for (const testFile of report.testResults) {
    // Without the package's folder, a moved benchmark still finds its pair.
    const path = relative(root, realpathSync(testFile.name)).replace(
      /^(packages\/[^/]+\/)?src\//,
      '',
    );
    if (testFile.status === 'failed' && !testFile.assertionResults.length) {
      failures.push({ name: path, message: testFile.message });
    }
    for (const test of testFile.assertionResults) {
      if (test.status === 'failed') {
        failures.push({
          name: `${path} > ${test.title}`,
          message: test.failureMessages?.[0],
        });
      }
      for (const group of test.benchmarks ?? []) {
        for (const task of group.tasks) {
          results.set(`${path} > ${test.title} > ${task.name}`, {
            hz: task.throughput.mean,
            rme: task.latency.rme,
          });
        }
      }
    }
  }
  return { results, failures };
}

/** Results per side and case: one entry per round. */
const samples = { base: new Map(), change: new Map() };
/** What failed, one line each, for the report. */
const failures = [];

for (let round = 0; round < rounds; round++) {
  const order = round % 2 ? ['change', 'base'] : ['base', 'change'];
  for (const suite of suites) {
    for (const side of order) {
      const dir = sides[side];
      const json = join(out, `${suite}.${side}.${round + 1}.json`);
      const args =
        suite === 'node'
          ? SUITES.node
          : ['--config', browserConfig(dir, side), ...SUITES[suite]];
      const log = join(out, `${suite}.${side}.log`);
      const where = `on the ${side}, round ${round + 1}`;
      console.log(`Round ${round + 1}/${rounds}: ${suite} on the ${side}`);
      const ok = run(
        'pnpm',
        [
          'exec',
          'vitest',
          'bench',
          ...args,
          '--reporter=json',
          `--outputFile.json=${json}`,
        ],
        dir,
        log,
        // Vitest sets `test` without it, and then the warnings count too.
        { NODE_ENV: 'production' },
      );
      if (!existsSync(json)) {
        console.error(`${suite} failed ${where}: see ${log}`);
        failures.push(`\`${suite}\` ${where}: no report, see \`${log}\``);
        continue;
      }
      // Keep what finished: one failed case must not discard the rest of the
      // run, or the medians compare unequal numbers of rounds unannounced.
      const parsed = readResults(json, dir);
      for (const [name, result] of parsed.results) {
        const list = samples[side].get(name) ?? [];
        list.push(result);
        samples[side].set(name, list);
      }
      for (const failure of parsed.failures) {
        const message = failure.message?.split('\n')[0].trim() || 'failed';
        console.error(`${failure.name} failed ${where}: ${message}`);
        failures.push(`\`${failure.name}\` ${where}: ${message}`);
      }
      if (!ok && !parsed.failures.length) {
        console.error(`${suite} failed ${where}: see ${log}`);
        failures.push(`\`${suite}\` ${where}: see \`${log}\``);
      }
    }
  }
}

const median = (list) => {
  const sorted = [...list].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};
const ops = (hz) =>
  hz >= 100 ? Math.round(hz).toLocaleString('en-US') : hz.toFixed(2);

/** How many rounds a case is missing on a side, for its cell. */
const short = (list) =>
  list.length < rounds ? ` (${list.length} of ${rounds} rounds)` : '';

const lines = [
  `# Benchmarks: ${baseSha.slice(0, 7)} → working tree`,
  '',
  `${rounds} round(s) per side; each case is the median of its rounds' mean ops/sec. A slowdown over ${threshold}% is marked ⚠️. Identical code moves too: where a suite pairs a raw case with a Tasty one, read the Tasty case against the raw one from the same run.`,
  '',
  '| Case | Base ops/sec | Change ops/sec | Change | ± |',
  '| --- | --: | --: | --: | --: |',
];
let slower = 0;
let compared = 0;
let partial = 0;
let oneSided = 0;
const names = new Set([...samples.base.keys(), ...samples.change.keys()]);
for (const name of names) {
  const list = samples.base.get(name);
  const after = samples.change.get(name);
  if (!list || !after) {
    oneSided++;
    const cell = (side) =>
      side ? `${ops(median(side.map((r) => r.hz)))}${short(side)}` : '—';
    lines.push(`| ${name} | ${cell(list)} | ${cell(after)} | not compared | |`);
    continue;
  }
  compared++;
  if (short(list) || short(after)) partial++;
  const before = median(list.map((r) => r.hz));
  const now = median(after.map((r) => r.hz));
  const delta = (now / before - 1) * 100;
  const noise = Math.max(...list.map((r) => r.rme), ...after.map((r) => r.rme));
  const mark = delta < -threshold ? ' ⚠️' : '';
  if (mark) slower++;
  lines.push(
    `| ${name} | ${ops(before)}${short(list)} | ${ops(now)}${short(after)} | ${delta > 0 ? '+' : ''}${delta.toFixed(1)}%${mark} | ±${noise.toFixed(1)}% |`,
  );
}
lines.push('');
if (failures.length) {
  lines.push(
    '**❌ A run failed.** The cases that finished are still in the table:',
    '',
    ...failures.map((failure) => `- ${failure}`),
    '',
  );
}
if (partial || oneSided) {
  lines.push(
    [
      partial
        ? `${partial} case(s) ran fewer than ${rounds} rounds on a side, as marked: their median rests on fewer samples.`
        : '',
      oneSided ? `${oneSided} case(s) ran on one side only.` : '',
    ]
      .filter(Boolean)
      .join(' '),
    '',
  );
}
lines.push(
  !compared
    ? '**❌ No case ran on both sides, so nothing was compared.**'
    : slower
      ? `**⚠️ ${slower} case(s) slower than ${threshold}%.** Only a case that runs the code you changed counts: elsewhere it is noise.`
      : '**✅ No case is slower than the threshold.**',
  '',
);
const report = lines.join('\n');
writeFileSync(join(out, 'report.md'), report);
console.log(`\n${report}\nResults in ${out}`);
process.exit(failures.length || !compared || slower ? 1 : 0);

/**
 * Runs one job on one side, in a thread of its own: Tasty keeps its
 * configuration and caches in module state and on `globalThis`, so two builds,
 * or two configurations, must not meet.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { installFault } from '../faults.mjs';

const { side, job } = workerData;
const texts = [];
const warnings = new Set();

console.warn = console.error = (...args) => warnings.add(args.join(' '));
if (side.isFaulty) installFault(side);

/** Records what `render` returns, or the error it throws. */
async function add(output, item, render) {
  let text;
  try {
    text = await render();
  } catch (error) {
    text = `THROWS ${error.message}`;
  }
  texts.push({ output, item, text });
}

const suite = await import(`./${job.suite}.mjs`);
if (job.corpus) await suite.renderCorpus(side, job.corpus, add);
else await suite.renderScenarios(side, add);

await add('warnings', `${job.suite}, ${job.corpus?.name ?? 'scenarios'}`, () =>
  [...warnings].join('\n'),
);
parentPort.postMessage(texts);

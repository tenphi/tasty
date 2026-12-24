/** The Node half: everything that Tasty renders without a browser. */
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { renameStateKeys, splitCorpus } from '../corpus.mjs';
import { runInParallel } from '../run-in-parallel.mjs';

const PART_SIZE = 1000;

function runJob(side, job) {
  const isFlight = job.suite === 'flight';

  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('worker.mjs', import.meta.url), {
      workerData: { side, job: renameStateKeys(job, side.stateKeys) },
      execArgv: isFlight ? ['--conditions=react-server'] : [],
      env: {
        ...process.env,
        NODE_ENV: isFlight ? 'production' : 'development',
      },
    });
    worker.once('message', resolve);
    worker.once('error', reject);
  });
}

export async function runNode(sides, corpora, report) {
  const suites = ['styles', 'static', 'flight'];
  const jobs = [
    ...corpora
      .flatMap((corpus) => splitCorpus(corpus, PART_SIZE))
      .flatMap((corpus) => suites.map((suite) => ({ suite, corpus }))),
    ...corpora
      .filter((corpus) => corpus.configs.length > 0)
      .map((corpus) => ({ suite: 'configs', corpus })),
    // Without a corpus, a suite runs the scenarios.
    ...suites.map((suite) => ({ suite })),
  ];

  // A job takes two threads, one for each side.
  await runInParallel(jobs, availableParallelism() / 2, async (job) => {
    report.compare(
      ...(await Promise.all(sides.map((side) => runJob(side, job)))),
    );
  });
}

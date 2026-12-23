/** Calls `run` for every job, at most `limit` at a time. */
export async function runInParallel(jobs, limit, run) {
  const queue = [...jobs];

  async function work() {
    while (queue.length > 0) await run(queue.shift());
  }

  await Promise.all(Array.from({ length: Math.ceil(limit) }, work));
}

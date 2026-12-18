// A bench file copies these into its own constants once:
// `import * as batching from '../test/bench'; const { BATCH, sink } = batching;`.
// Vitest turns an imported binding into a getter on the module object, so a
// loop that reads one calls the getter on every iteration: that took the LRU's
// repeat hit from 5 ns to 14 ns.

/**
 * Operations one sample times, for benchmark cases that take less than about
 * a microsecond. Timing such a call alone measures the clock: reading it costs
 * some 60 ns on a Linux VM, more than a cached `parseStyle()`. It also fills
 * Tinybench's time budget with millions of samples, which on a fast machine
 * outgrew the longest array V8 allows. A batched case names `BATCH` in its
 * group's title; its time per operation is its mean divided by `BATCH`.
 */
export const BATCH = 1000;

/**
 * Where a batch stores what each call returns, so the optimizer cannot drop
 * calls whose result goes unused: `sink[i & 7] = fn()`.
 */
export const sink: unknown[] = new Array(8);

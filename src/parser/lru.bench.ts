import { test } from 'vitest';

import { Lru } from './lru';

const SIZE = 2000;

/**
 * Operations per sample. One LRU operation takes a few nanoseconds, less than
 * reading the clock, so timing them one at a time measured the timer, and
 * filled each second with so many samples that on a fast machine Tinybench
 * outgrew the longest array V8 allows (`RangeError: Invalid array length`).
 */
const BATCH = 1000;

const keys = Array.from({ length: SIZE }, (_, i) => `key-${i}`);
const MRU_KEY = keys[SIZE - 1];

function makeFilled(): Lru<string, number> {
  const lru = new Lru<string, number>(SIZE);
  for (let i = 0; i < SIZE; i++) lru.set(keys[i], i);
  return lru;
}

const readCache = makeFilled();
const mruCache = makeFilled();
// Make the last key the MRU entry so the "already MRU" fast path is measured.
mruCache.get(MRU_KEY);

let writeCache = new Lru<string, number>(512);
let cursor = 0;
let written = 0;
/** Every batch's reads end here, so the optimizer cannot drop them as unused. */
let checksum = 0;

test(`Lru, ${BATCH} operations per sample`, async ({ bench }) => {
  await bench.compare(
    // The steady-state shape: reads land on non-MRU entries and have to rewire
    // the list. This is what tasty's caches do on every render.
    bench('get (scattered hits, rewires the list)', () => {
      let sum = 0;
      for (let i = 0; i < BATCH; i++) {
        sum ^= readCache.get(keys[cursor])!;
        cursor = cursor + 1 === SIZE ? 0 : cursor + 1;
      }
      checksum = sum;
    }),

    bench('get (repeat hit on MRU entry)', () => {
      let sum = 0;
      for (let i = 0; i < BATCH; i++) sum ^= mruCache.get(MRU_KEY)!;
      checksum = sum;
    }),

    bench('get (miss)', () => {
      let sum = 0;
      for (let i = 0; i < BATCH; i++) sum ^= readCache.get('absent') ?? 1;
      checksum = sum;
    }),

    bench(
      'set (fresh keys, with eviction)',
      {
        beforeAll() {
          writeCache = new Lru<string, number>(512);
          written = 0;
        },
      },
      () => {
        for (let i = 0; i < BATCH; i++) {
          writeCache.set(`w-${written}`, written++);
        }
      },
    ),
  );
});

export { checksum };

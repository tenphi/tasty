import { test } from 'vitest';

import * as batching from '../test/bench';
import { getGlobalParser, parseStyle } from '../utils/styles';

const { BATCH, sink } = batching;

const POOL_SIZE = 2000;
let idx = 0;

function makeValuePool(n: number): string[] {
  return Array.from(
    { length: n },
    (_, i) => `${i}px ${i + 1}px ${i + 2}px ${i + 3}px`,
  );
}

function makeColorPool(n: number): string[] {
  return Array.from(
    { length: n },
    (_, i) => `#color-${i}.${(50 + (i % 50)) / 100}`,
  );
}

function makeMixedPool(n: number): string[] {
  return Array.from(
    { length: n },
    (_, i) => `0 ${i}px ${i + 1}px #shadow-${i}`,
  );
}

function makeLayeredPool(n: number): string[] {
  return Array.from(
    { length: n },
    (_, i) =>
      `url("/img-${i},x.png") no-repeat center / ${i + 10}px ${i + 20}px, ` +
      `linear-gradient(45deg, #shade-${i}, transparent)`,
  );
}

function makeGroupedPool(n: number): string[] {
  return Array.from(
    { length: n },
    (_, i) =>
      `${i}px solid #border-${i} / ${i + 1}px dashed #accent-${i}, ${i + 2}px`,
  );
}

const valuePool = makeValuePool(POOL_SIZE);
const colorPool = makeColorPool(POOL_SIZE);
const mixedPool = makeMixedPool(POOL_SIZE);
const layeredPool = makeLayeredPool(POOL_SIZE);
const groupedPool = makeGroupedPool(POOL_SIZE);

parseStyle('2x 4x');

test('parseStyle', async ({ bench }) => {
  await bench.compare(
    bench(
      'spacing values (cold)',
      {
        beforeAll() {
          getGlobalParser().clearCache();
          idx = 0;
        },
      },
      () => {
        parseStyle(valuePool[idx++ % POOL_SIZE]);
      },
    ),

    bench(
      'color tokens (cold)',
      {
        beforeAll() {
          getGlobalParser().clearCache();
          idx = 0;
        },
      },
      () => {
        parseStyle(colorPool[idx++ % POOL_SIZE]);
      },
    ),

    bench(
      'mixed values (cold)',
      {
        beforeAll() {
          getGlobalParser().clearCache();
          idx = 0;
        },
      },
      () => {
        parseStyle(mixedPool[idx++ % POOL_SIZE]);
      },
    ),

    bench(
      'layered functions (cold)',
      {
        beforeAll() {
          getGlobalParser().clearCache();
          idx = 0;
        },
      },
      () => {
        parseStyle(layeredPool[idx++ % POOL_SIZE]);
      },
    ),

    bench(
      'comma and slash groups (cold)',
      {
        beforeAll() {
          getGlobalParser().clearCache();
          idx = 0;
        },
      },
      () => {
        parseStyle(groupedPool[idx++ % POOL_SIZE]);
      },
    ),
  );
});

test(`parseStyle (cached), ${BATCH} operations per sample`, async ({
  bench,
}) => {
  await bench('spacing values (cached)', () => {
    for (let i = 0; i < BATCH; i++) sink[i & 7] = parseStyle('2x 4x');
  }).run();
});

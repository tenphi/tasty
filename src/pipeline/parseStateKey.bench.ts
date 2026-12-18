import { test } from 'vitest';

import * as batching from '../test/bench';

import { clearParseCache, parseStateKey } from './parseStateKey';

const { BATCH, sink } = batching;

const POOL_SIZE = 6000;
let idx = 0;

function makeSimplePool(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `mod-${i}`);
}

function makeComplexPool(n: number): string[] {
  return Array.from(
    { length: n },
    (_, i) =>
      `@root(schema=s${i}) | (!@root(schema) & @media(min-width: ${600 + i}px))`,
  );
}

function makeValuePool(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `variant-${i}=value-${i}`);
}

const simplePool = makeSimplePool(POOL_SIZE);
const complexPool = makeComplexPool(POOL_SIZE);
const valuePool = makeValuePool(POOL_SIZE);

const COMPLEX_KEY =
  '@root(schema=dark) | (!@root(schema) & @media(prefers-color-scheme: dark))';

parseStateKey(':hover');
parseStateKey(COMPLEX_KEY);

test('parseStateKey', async ({ bench }) => {
  await bench.compare(
    bench(
      'simple key (cold)',
      {
        beforeAll() {
          clearParseCache();
          idx = 0;
        },
      },
      () => {
        parseStateKey(simplePool[idx++ % POOL_SIZE]);
      },
    ),

    bench(
      'value modifier (cold)',
      {
        beforeAll() {
          clearParseCache();
          idx = 0;
        },
      },
      () => {
        parseStateKey(valuePool[idx++ % POOL_SIZE]);
      },
    ),

    bench(
      'complex key (cold)',
      {
        beforeAll() {
          clearParseCache();
          idx = 0;
        },
      },
      () => {
        parseStateKey(complexPool[idx++ % POOL_SIZE]);
      },
    ),
  );
});

test(`parseStateKey (cached), ${BATCH} operations per sample`, async ({
  bench,
}) => {
  await bench.compare(
    bench('simple key (cached)', () => {
      for (let i = 0; i < BATCH; i++) sink[i & 7] = parseStateKey(':hover');
    }),

    bench('complex key (cached)', () => {
      for (let i = 0; i < BATCH; i++) sink[i & 7] = parseStateKey(COMPLEX_KEY);
    }),
  );
});

import { test } from 'vitest';

import * as batching from '../test/bench';

import { okhslToSrgb } from './color-math';

const { BATCH, sink } = batching;

const COLORS = Array.from(
  { length: 2048 },
  (_, i) =>
    [(i * 137.508) % 360, (i % 101) / 100, ((i * 17) % 101) / 100] as const,
);

let index = 0;

test(`color math, ${BATCH} operations per sample`, async ({ bench }) => {
  await bench('OKHSL to sRGB', () => {
    for (let i = 0; i < BATCH; i++) {
      const [h, s, l] = COLORS[index++ & (COLORS.length - 1)];
      sink[i & 7] = okhslToSrgb(h, s, l);
    }
  }).run();
});

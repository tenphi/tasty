import { test } from 'vitest';

import * as batching from '../test/bench';
import { modAttrs } from './mod-attrs';

const { BATCH, sink } = batching;

const stableMods = { active: true, size: 'large', disabled: false };
const equivalentMods = Array.from({ length: 1000 }, () => ({
  active: true,
  size: 'large',
  disabled: false,
}));
const variedMods = Array.from({ length: 1000 }, (_, index) => ({
  active: index % 2 === 0,
  level: index,
  size: `size-${index}`,
}));
let index = 0;

modAttrs(stableMods);

test(`modAttrs, ${BATCH} operations per sample`, async ({ bench }) => {
  await bench.compare(
    bench('stable modifier map', () => {
      for (let i = 0; i < BATCH; i++) {
        sink[i & 7] = modAttrs(stableMods);
      }
    }),

    bench('equivalent modifier maps', () => {
      for (let i = 0; i < BATCH; i++) {
        sink[i & 7] = modAttrs(equivalentMods[index++ % equivalentMods.length]);
      }
    }),

    bench('varied modifier maps', () => {
      for (let i = 0; i < BATCH; i++) {
        sink[i & 7] = modAttrs(variedMods[index++ % variedMods.length]);
      }
    }),
  );
});

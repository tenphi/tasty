import { test } from 'vitest';

import { expandDimensionShorthands } from '../parser/state-key';
import * as batching from '../test/bench';
import type { Styles } from '../styles/types';
import {
  extractLocalPredefinedStates,
  extractPredefinedStateRefs,
} from './index';

const { BATCH, sink } = batching;

const POOL_SIZE = 6000;
let index = 0;

const dimensionQueries = Array.from(
  { length: POOL_SIZE },
  (_, i) => `${600 + i}px <= w < ${1200 + i}px and h > 40x`,
);
const stateExpressions = Array.from(
  { length: POOL_SIZE },
  (_, i) => `@mobile-${i} & @dark | @compact & !@starting`,
);
const styles = Array.from(
  { length: POOL_SIZE },
  (_, i) =>
    ({
      display: 'flex',
      padding: `${i}px`,
      fill: '#surface',
      '@mobile': `@media(w < ${600 + i}px)`,
    }) as Styles,
);

test(`advanced state helpers, ${BATCH} operations per sample`, async ({
  bench,
}) => {
  await bench.compare(
    bench('expand dimension shorthands', () => {
      for (let i = 0; i < BATCH; i++) {
        sink[i & 7] = expandDimensionShorthands(
          dimensionQueries[index++ % POOL_SIZE],
        );
      }
    }),

    bench('extract predefined state references', () => {
      for (let i = 0; i < BATCH; i++) {
        sink[i & 7] = extractPredefinedStateRefs(
          stateExpressions[index++ % POOL_SIZE],
        );
      }
    }),

    bench('extract local predefined states (cold)', () => {
      for (let i = 0; i < BATCH; i++) {
        sink[i & 7] = extractLocalPredefinedStates({
          ...(styles[index++ % POOL_SIZE] as Record<string, unknown>),
        } as Styles);
      }
    }),
  );
});

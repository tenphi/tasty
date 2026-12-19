import { test } from 'vitest';

import { clearConditionCache } from './materialize';
import { clearParseCache } from './parseStateKey';
import { clearPipelineCache, renderStyles } from './index';
import { clearSimplifyCache } from './simplify';
import type { Styles } from '../styles/types';
import * as batching from '../test/bench';

const { BATCH, sink } = batching;

function clearAllCaches() {
  clearPipelineCache();
  clearParseCache();
  clearConditionCache();
  clearSimplifyCache();
}

const POOL_SIZE = 6000;
let idx = 0;

function makeSimplePool(n: number): Styles[] {
  return Array.from({ length: n }, (_, i) => ({
    display: 'flex',
    flow: 'column',
    padding: `${i}px`,
    gap: `${i + 1}px`,
    fill: '#surface',
  }));
}

function makeComplexPool(n: number): Styles[] {
  return Array.from({ length: n }, (_, i) => ({
    padding: {
      '': `${i}px`,
      '@media(width < 768px)': `${i + 1}px`,
    },
    fill: {
      '': '#surface',
      ':hover': `#primary-${i}`,
      disabled: `#muted-${i}`,
    },
    color: {
      '': '#text',
      '@root(schema=dark)': `#text-dark-${i}`,
    },
    border: `${(i % 4) + 1}bw solid #border`,
    radius: '1r',
  }));
}

function makeMixedOrPool(n: number): Styles[] {
  return Array.from({ length: n }, (_, i) => ({
    display: {
      '': 'block',
      '@supports(display: grid) & hovered': 'grid',
      '@media(w < 700px) | focused': i % 2 ? 'flex' : 'inline-flex',
    },
    color: {
      '': '#text',
      '@supports(container-type: scroll-state) & @(scroll-state(scrolled: block-end))': `#text-${i}`,
    },
  }));
}

/**
 * Three state maps without a default on styles one handler reads, each key
 * an `&` of two modifiers. The handler's combinations then AND one negation
 * chain per map: the case `pruneContradictedOrBranches` must not re-simplify
 * once per branch. Modifier names are unique per entry, so nothing is cached.
 */
function makeSiblingMapPool(n: number): Styles[] {
  const map = (i: number, style: string) =>
    Object.fromEntries(
      [0, 1, 2].map((k) => [
        `${style}${i}k${k}a & ${style}${i}k${k}b`,
        `${k}x`,
      ]),
    );

  return Array.from({ length: n }, (_, i) => ({
    padding: '2x',
    paddingTop: map(i, 't'),
    paddingLeft: map(i, 'l'),
    paddingRight: map(i, 'r'),
  }));
}

const simplePool = makeSimplePool(POOL_SIZE);
const complexPool = makeComplexPool(POOL_SIZE);
const mixedOrPool = makeMixedOrPool(POOL_SIZE);

const cachedComplexStyles: Styles = {
  padding: {
    '': '4x',
    '@media(width < 768px)': '2x',
  },
  fill: {
    '': '#surface',
    ':hover': '#primary',
    disabled: '#muted',
  },
  color: {
    '': '#text',
    '@root(schema=dark)': '#text-dark',
  },
  border: '1bw solid #border',
  radius: '1r',
};

renderStyles(cachedComplexStyles);

test('renderStyles', async ({ bench }) => {
  await bench.compare(
    bench(
      'simple styles (5 properties, cold)',
      {
        beforeAll() {
          clearAllCaches();
          idx = 0;
        },
      },
      () => {
        renderStyles(simplePool[idx++ % POOL_SIZE]);
      },
    ),

    bench(
      'complex state map (cold)',
      {
        beforeAll() {
          clearAllCaches();
          idx = 0;
        },
      },
      () => {
        renderStyles(complexPool[idx++ % POOL_SIZE]);
      },
    ),

    bench(
      'mixed OR state map (cold)',
      {
        beforeAll() {
          clearAllCaches();
          idx = 0;
        },
      },
      () => {
        renderStyles(mixedOrPool[idx++ % POOL_SIZE]);
      },
    ),
  );
});

test(`renderStyles (cached), ${BATCH} operations per sample`, async ({
  bench,
}) => {
  await bench('complex state map (cached)', () => {
    for (let i = 0; i < BATCH; i++) {
      sink[i & 7] = renderStyles(cachedComplexStyles);
    }
  }).run();
});

// Last and in a group of its own: a render here takes milliseconds, and in
// the group above it slowed the other cases down.
test('renderStyles, several maps on one handler', async ({ bench }) => {
  let pool: Styles[] = [];

  await bench(
    'sibling maps without a default (cold)',
    {
      beforeAll() {
        clearAllCaches();
        idx = 0;
        pool = makeSiblingMapPool(POOL_SIZE);
      },
    },
    () => {
      renderStyles(pool[idx++ % POOL_SIZE]);
    },
  ).run();
});

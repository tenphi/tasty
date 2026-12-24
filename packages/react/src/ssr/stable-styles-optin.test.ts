/**
 * `stableStyles` is what lets chunk cache keys be memoized on a styles object.
 * Storing an entry is the expensive half of that memo, so it must only happen
 * where the entry will be read back: on the server, which has no equivalent of
 * the class names that core's `createClassNames()` keeps and therefore re-enters
 * `computeStyles()` with the same object on every render.
 *
 * This file runs in the node project, so `document` is undefined — the server
 * shape. The client half lives in `src/tasty-stable-styles.test.tsx`.
 */

import { createElement, type ElementType } from 'react';
import { renderToString } from 'react-dom/server';

import type * as ChunksModule from '@tastyle/core/src/chunks';
import { tasty } from '../tasty';

import { ServerStyleCollector } from '@tastyle/core/src/ssr/collector';
import { registerSSRCollectorGetterGlobal } from '@tastyle/core/src/ssr/ssr-collector-ref';

const { optIns } = vi.hoisted(() => ({
  optIns: [] as (boolean | undefined)[],
}));

vi.mock('@tastyle/core/src/chunks', async (importOriginal) => {
  const actual = (await importOriginal()) as typeof ChunksModule;
  return {
    ...actual,
    generateChunkCacheKey: (
      styles: Parameters<typeof actual.generateChunkCacheKey>[0],
      chunkName: string,
      styleKeys: string[],
      reusable?: boolean,
    ) => {
      optIns.push(reusable);
      return actual.generateChunkCacheKey(
        styles,
        chunkName,
        styleKeys,
        reusable,
      );
    },
  };
});

function render(Component: unknown, props: object = {}) {
  const collector = new ServerStyleCollector();
  registerSSRCollectorGetterGlobal(() => collector);
  try {
    renderToString(createElement(Component as ElementType, props));
  } finally {
    registerSSRCollectorGetterGlobal(null as never);
  }
}

beforeEach(() => {
  optIns.length = 0;
});

describe('stableStyles opt-in on the server', () => {
  it('opts in for a factory rendering its own styles', () => {
    const Card = tasty({ as: 'div', styles: { display: 'flex' } });

    render(Card);

    expect(optIns.length).toBeGreaterThan(0);
    expect(optIns.every((reusable) => reusable === true)).toBe(true);
  });

  it('does not opt in when instance styles produce a per-render object', () => {
    const Card = tasty({ as: 'div', styles: { display: 'flex' } });

    render(Card, { styles: { color: '#text' } });

    expect(optIns.length).toBeGreaterThan(0);
    expect(optIns.some((reusable) => reusable === true)).toBe(false);
  });
});

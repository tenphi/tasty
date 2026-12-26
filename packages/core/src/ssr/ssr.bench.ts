import { test } from 'vitest';

import { computeStylesWith } from '../compute-styles';
import type { Styles } from '../styles/types';

import { ServerStyleCollector } from './collector';
import { registerSSRCollectorGetterGlobal } from './ssr-collector-ref';

/**
 * On the server, `createClassNames()` in component/styles.ts keeps no class
 * names between renders — it does so only with a `document`, because
 * `computeStyles()` is what feeds the per-request collector. So every render
 * of every component re-enters `computeStyles()` with the same factory styles
 * object, and re-derives the same chunk cache keys.
 *
 * That is the case `stableStyles` exists for, and this is where it is worth
 * measuring: the whole call, not just key generation.
 */
const factoryStyles = {
  display: 'flex',
  flow: 'column',
  padding: '2x',
  gap: '1x',
  fill: { _: '#surface', ':hover': '#primary', disabled: '#muted' },
  color: { _: '#text', '@root(schema=dark)': '#text-dark' },
  border: '1bw solid #border',
  radius: '1r',
  preset: 't3',
} as Styles;

const collector = new ServerStyleCollector();
registerSSRCollectorGetterGlobal(() => collector);

// The first render of a request allocates the class names; every render after
// it is a repeat, which is what a page full of one component looks like.
computeStylesWith(factoryStyles, { stableStyles: true });

test('SSR repeat render of one factory', async ({ bench }) => {
  await bench('computeStyles (stable factory styles)', () => {
    computeStylesWith(factoryStyles, { stableStyles: true });
  }).run();
});

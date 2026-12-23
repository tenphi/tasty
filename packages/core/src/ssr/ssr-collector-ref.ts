/**
 * How the engine finds the collector that `runWithCollector()` bound, without
 * importing `node:async_hooks`, which a browser bundle must not contain.
 *
 * The server entry registers a getter that reads the `AsyncLocalStorage`. It
 * lives on `globalThis`, because a framework can load this module more than
 * once: Astro has the middleware and the page components in different module
 * graphs.
 *
 * A framework with its own way to find the collector of a request passes it in
 * a `RequestScope` instead (`../rsc-cache.ts`).
 */

import type { ServerStyleCollector } from './collector';

type SSRCollectorGetter = () => ServerStyleCollector | null;

const GETTER_KEY = '__tastyle_ssr_collector_getter__';

export function registerSSRCollectorGetterGlobal(fn: SSRCollectorGetter): void {
  (globalThis as Record<string, unknown>)[GETTER_KEY] = fn;
}

export function getRegisteredSSRCollector(): ServerStyleCollector | null {
  const getter = (globalThis as Record<string, unknown>)[GETTER_KEY] as
    SSRCollectorGetter | undefined;

  return getter?.() ?? null;
}

/**
 * Global reference to the SSR collector getter function.
 *
 * This indirection avoids importing 'node:async_hooks' in the browser bundle.
 * The SSR entry point sets this ref when loaded on the server. The useStyles
 * hook calls it if set; on the client it stays null and is never called.
 *
 * Two getters, tried in this order:
 *
 * - A globalThis getter (`registerSSRCollectorGetterGlobal`), shared across
 *   module graphs, for frameworks like Astro where middleware and page
 *   components live in different ones. It reads `AsyncLocalStorage`, so it
 *   finds a collector only inside `runWithCollector()`: that one belongs to
 *   the current request.
 * - A module-level getter, set by Next.js TastyRegistry. In Next.js App
 *   Router the RSC and SSR module graphs load separate copies of this
 *   module, so it is invisible to server components (RSC layer), which
 *   correctly fall through to inline RSC styles. It returns the collector of
 *   the registry created last, which under concurrent requests can be
 *   another request's: `tasty()` and `useStyles()` read the registry's
 *   context first.
 */

import type { ServerStyleCollector } from './collector';

type SSRCollectorGetter = () => ServerStyleCollector | null;

const GETTER_KEY = '__tasty_ssr_collector_getter__';

let _getSSRCollector: SSRCollectorGetter | null = null;

/**
 * Register the collector getter in the current module graph only.
 * Used by Next.js TastyRegistry.
 */
export function registerSSRCollectorGetter(fn: SSRCollectorGetter): void {
  _getSSRCollector = fn;
}

/**
 * Register the collector getter on globalThis so it is visible across
 * separate module graphs (e.g. Astro middleware ↔ page components).
 */
export function registerSSRCollectorGetterGlobal(fn: SSRCollectorGetter): void {
  (globalThis as Record<string, unknown>)[GETTER_KEY] = fn;
}

/**
 * Retrieve the SSR collector: the request's `runWithCollector()` one first,
 * then the module-level one.
 */
export function getRegisteredSSRCollector(): ServerStyleCollector | null {
  const getter = (globalThis as Record<string, unknown>)[GETTER_KEY] as
    SSRCollectorGetter | undefined;

  return getter?.() ?? _getSSRCollector?.() ?? null;
}

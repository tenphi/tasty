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
 *   correctly fall through to inline RSC styles. It returns the collector
 *   `registerRegistryCollector()` bound to the current request.
 */

import type { ServerStyleCollector } from './collector';

type SSRCollectorGetter = () => ServerStyleCollector | null;

const GETTER_KEY = '__tastyle_ssr_collector_getter__';

let _getSSRCollector: SSRCollectorGetter | null = null;

/**
 * Register the collector getter in the current module graph only.
 */
export function registerSSRCollectorGetter(fn: SSRCollectorGetter): void {
  _getSSRCollector = fn;
}

interface RequestStorage {
  getStore(): ServerStyleCollector | undefined;
  enterWith(collector: ServerStyleCollector): void;
}

type RequestStorageClass = new () => RequestStorage;

/**
 * An `AsyncLocalStorage` for registry collectors, where the server has one.
 * Next.js puts the class on `globalThis`; Node 20.16+ also lends it through
 * `process.getBuiltinModule()`, which, unlike an import of `node:async_hooks`,
 * a browser bundle never sees.
 */
function createRequestStorage(): RequestStorage | null {
  const g = globalThis as {
    AsyncLocalStorage?: RequestStorageClass;
    process?: {
      getBuiltinModule?: (
        id: string,
      ) => { AsyncLocalStorage?: RequestStorageClass } | undefined;
    };
  };

  let Storage = g.AsyncLocalStorage;

  if (typeof Storage !== 'function') {
    try {
      Storage =
        g.process?.getBuiltinModule?.('node:async_hooks')?.AsyncLocalStorage;
    } catch {
      Storage = undefined;
    }
  }

  if (typeof Storage !== 'function') return null;

  const storage = new Storage();

  return typeof storage.enterWith === 'function' ? storage : null;
}

/** `undefined` until the first registry looks it up. */
let registryStorage: RequestStorage | null | undefined;
let lastRegistryCollector: ServerStyleCollector | null = null;

function getRegistryCollector(): ServerStyleCollector | null {
  return registryStorage?.getStore() ?? lastRegistryCollector;
}

/**
 * Bind a Next.js `TastyRegistry`'s collector to the request that renders it,
 * for the style functions that have no React context to read.
 *
 * React's server renderer runs a request's work in an `AsyncLocalStorage`
 * scope, and resumes a suspended part of it from a callback registered during
 * that work, so a store entered while the registry renders follows the rest
 * of that request and no other. Where the server has no `AsyncLocalStorage`,
 * or a part of the request renders outside that store, the lookup falls back
 * to the registry created last, which under concurrent requests can be
 * another request's.
 */
export function registerRegistryCollector(
  collector: ServerStyleCollector,
): void {
  if (registryStorage === undefined) registryStorage = createRequestStorage();
  registryStorage?.enterWith(collector);
  lastRegistryCollector = collector;
  _getSSRCollector = getRegistryCollector;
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

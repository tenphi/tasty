/**
 * The React context in which `TastyRegistry` provides the collector of its
 * server render.
 *
 * React keeps the context of each request, also where it stops a render and
 * continues it later. Nothing else does. An `AsyncLocalStorage` that the
 * registry enters is lost when a client component waited for a Server
 * Component: React then renders it from the reader of the payload, which never
 * was in the scope of the registry.
 */

import React from 'react';
import type { Context } from 'react';
import type { ServerStyleCollector } from '@tastyle/core/ssr';

let context: Context<ServerStyleCollector | null> | undefined;

/**
 * The styles of Server Components on a page with a nonce, by their `href`.
 * `NonceStyle` adds them, and the registry of the collector writes them.
 */
export const nonceStyles = new WeakMap<
  ServerStyleCollector,
  Map<string, string>
>();

/** Whether React is its development build, which it also decides only once. */
let isDev: boolean | undefined;

/**
 * Created by the first registry. Server Components import this module too, and
 * React's `react-server` build has no `createContext`. For the same reason it is
 * read off the default export: a named import would fail to link there.
 */
export function getTastySSRContext(): Context<ServerStyleCollector | null> {
  return (context ??= React.createContext<ServerStyleCollector | null>(null));
}

/**
 * The collector of the nearest `TastyRegistry`, for the component that renders
 * now. `undefined` in the browser, where the registry has none, and outside a
 * render, such as at the top of a module.
 *
 * The style functions are plain functions: they may be called in a condition,
 * in a loop or in the callback of `useMemo()`. `use()` allows that, but outside
 * a render it throws, and React's development build also logs an error, there
 * and in the callback of a hook. Neither call is a mistake, so nothing of it
 * may show.
 */
export function getRegistryCollector(): ServerStyleCollector | undefined {
  if (!context || typeof document !== 'undefined') return undefined;

  // Not at the top of the module: a page without a bundler loads that too, and
  // has no `process`. Kept, because reading `process.env` is slow in Node.
  isDev ??= process.env.NODE_ENV !== 'production';
  if (!isDev) return readContext(context);

  const { error } = console;
  console.error = () => undefined;
  try {
    return readContext(context);
  } finally {
    console.error = error;
  }
}

function readContext(
  registry: Context<ServerStyleCollector | null>,
): ServerStyleCollector | undefined {
  try {
    return React.use(registry) ?? undefined;
  } catch {
    return undefined;
  }
}

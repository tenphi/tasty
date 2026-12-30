/**
 * Client-side cache hydration for SSR/RSC.
 *
 * Registers the class names and the at-rules that the server wrote with the
 * client injector. If the runtime is not initialized yet, registration is
 * deferred until its first use. With hash-based naming, only a list of hashes
 * needs to cross the wire — no cache keys or counters.
 */

import { hydrateStoredGlobalInjector } from '../injector/global-state';

/**
 * Hydrate the client-side style registry from the server's list, the one of
 * `collector.getRenderedClassNames()`.
 *
 * Call this before ReactDOM.hydrateRoot() or ensure it runs before
 * any tasty() component renders on the client.
 *
 * When called without arguments, reads the list from `window.__TASTY__`
 * (populated by inline scripts emitted during SSR/RSC streaming).
 */
export function hydrateTastyClasses(classes?: string[]): void {
  if (typeof document === 'undefined') return;

  if (!classes) {
    classes = typeof window !== 'undefined' ? window.__TASTY__ : undefined;
  }

  if (!classes?.length) return;

  hydrateStoredGlobalInjector(classes);
}

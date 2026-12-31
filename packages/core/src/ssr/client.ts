/**
 * Browser-safe SSR hydration for any framework.
 *
 * `@tastyle/core/ssr` also carries the server collector and its
 * `AsyncLocalStorage` integration; this entry is only the client half, with no
 * import side effects. Call `hydrateTastyClasses()` before `hydrateRoot()`.
 * (`@tastyle/astro/client` runs the same call on import.)
 *
 * @example
 * ```tsx
 * import { hydrateTastyClasses } from '@tastyle/react/ssr/client';
 *
 * hydrateTastyClasses();
 * hydrateRoot(document.getElementById('root')!, <App />);
 * ```
 */

export { hydrateTastyClasses } from './hydrate';

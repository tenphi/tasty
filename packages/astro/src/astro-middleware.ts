/**
 * Astro middleware entrypoint for `tastyIntegration()`.
 *
 * Registered via `addMiddleware()` as `@tastyle/astro/middleware`.
 * Exposed as a package subpath only so Astro can resolve it — use
 * `tastyMiddleware()` directly if you need manual middleware composition.
 *
 * This is the islands variant: the page lists its classes and at-rules, so that
 * hydrating islands don't write them again. See
 * `./astro-middleware-static` for the variant used by
 * `tastyIntegration({ islands: false })`.
 */

import { tastyMiddleware } from './astro';

export const onRequest = tastyMiddleware({ transferCache: true });

/**
 * What server integrations (the Astro middleware, the Next.js registry) need.
 * Not public: it can change in any release.
 *
 * The Next.js registry is a client component, so nothing in this graph may
 * import a `node:` module, which the public `@tastyle/core/ssr` does. It must
 * not load the hydration code either: that belongs to the client.
 */

export { getRuntimeConfigState } from '../config-resources';
export { ServerStyleCollector } from '../ssr/collector';
export { findUnsafeCSSResource } from '../ssr/css-resources';
export { registerRegistryCollector } from '../ssr/ssr-collector-ref';

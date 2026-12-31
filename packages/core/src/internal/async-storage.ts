/**
 * Finding a request's collector through `AsyncLocalStorage`, for server
 * integrations that cannot wrap the tree in a provider, such as the Astro
 * middleware. Not public: it can change in any release.
 *
 * It imports `node:async_hooks`. No other internal entry may, so client code
 * must never import this one.
 */

export { getSSRCollector, runWithCollector } from '../ssr/async-storage';
export { registerSSRCollectorGetterGlobal } from '../ssr/ssr-collector-ref';

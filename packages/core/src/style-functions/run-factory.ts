import type { StyleTarget } from '../rsc-cache';
import { createClientState } from '../utils/client-state';

/** The last factory that ran for a name: its deps, and what it returned. */
type Factories = Map<string, { deps: readonly unknown[]; result: string }>;

const getPageFactories = /* @__PURE__ */ createClientState(
  (): Factories => new Map(),
);

/** By the collector or the cache of a request. */
const requestFactories = /* @__PURE__ */ new WeakMap<object, Factories>();

function getFactories(
  target: StyleTarget,
  root?: Document | ShadowRoot,
): Factories {
  if (target.mode === 'client') return getPageFactories(root ?? document);

  const request = target.mode === 'ssr' ? target.collector : target.cache;
  let factories = requestFactories.get(request);
  if (!factories) {
    factories = new Map();
    requestFactories.set(request, factories);
  }
  return factories;
}

/**
 * Runs the factory of `useKeyframes()` or `useRawCSS()`, unless the last one
 * with this name had equal deps: then its rule stays. A server render has to
 * do the same as the browser, or the page would change on hydration.
 *
 * @param name - The name or `id` that its author chose, after the kind of rule
 * @param run - Runs the factory and writes its rule. Returns `''` for no rule
 */
export function runFactory(
  target: StyleTarget,
  root: Document | ShadowRoot | undefined,
  name: string,
  deps: readonly unknown[],
  run: () => string,
): string {
  const factories = getFactories(target, root);
  const last = factories.get(name);
  if (last && areDepsEqual(last.deps, deps)) return last.result;

  const result = run();
  if (result) factories.set(name, { deps, result });
  return result;
}

function areDepsEqual(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((dep, i) => Object.is(dep, b[i]));
}

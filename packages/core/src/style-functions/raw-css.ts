import { injectRawCSS } from '../injector';
import { getStyleTarget, pushRSCCSS } from '../rsc-cache';
import type { GetInlineCache } from '../rsc-cache';
import { createClientState } from '../utils/client-state';
import { depsEqual } from '../utils/deps-equal';
import { hashString } from '../utils/hash';

export interface RawCSSOptions {
  /**
   * Shadow root or document to inject into. Update tracking is per-root: the
   * same id in two roots holds a separate injection in each.
   */
  root?: Document | ShadowRoot;
  /**
   * Stable identifier for update tracking (client-only). When provided,
   * changing the CSS content will dispose the previous injection and inject
   * the new one. Without an id, deduplication is purely content-based (same
   * CSS is injected only once). In RSC mode, renders are single-pass so
   * update tracking does not apply.
   */
  id?: string;
}

interface ClientEntry {
  css: string;
  dispose: () => void;
}

interface ClientRawCSSState {
  /** id -> the single injection that slot currently owns */
  entries: Map<string, ClientEntry>;
  /** content hashes injected without an id (permanent, deduped) */
  dedup: Set<string>;
  /** id -> last factory deps, to skip re-evaluating the factory */
  deps: Map<string, readonly unknown[]>;
}

const getClientState = /* @__PURE__ */ createClientState(
  (): ClientRawCSSState => ({
    entries: new Map(),
    dedup: new Set(),
    deps: new Map(),
  }),
);

/**
 * `useRawCSS()` without a framework: writes CSS text to the collector of a
 * server render, to the inline cache or to the page.
 *
 * @param getInlineCache - Returns the cache of the current request
 */
export function emitRawCSS(
  cssOrFactory: string | (() => string),
  depsOrOptions?: readonly unknown[] | RawCSSOptions,
  options?: RawCSSOptions,
  getInlineCache?: GetInlineCache,
): void {
  const isFactory = typeof cssOrFactory === 'function';

  const deps =
    isFactory && Array.isArray(depsOrOptions) ? depsOrOptions : undefined;
  const opts = isFactory
    ? options
    : (depsOrOptions as RawCSSOptions | undefined);
  const id = opts?.id;

  const target = getStyleTarget(getInlineCache);

  const state =
    target.mode === 'client' ? getClientState(opts?.root ?? document) : null;

  // Client deps cache: skip factory re-evaluation when deps haven't changed
  if (isFactory && deps && id && state) {
    const cachedDeps = state.deps.get(id);
    if (cachedDeps && depsEqual(cachedDeps, deps)) {
      return;
    }
  }

  const css = isFactory
    ? (cssOrFactory as () => string)()
    : (cssOrFactory as string);

  if (!css.trim()) return;

  if (target.mode !== 'client') {
    // A slot key (explicit `id`) replaces, matching client update tracking;
    // content-hashed keys only dedup.
    const key = `${target.mode === 'rsc' ? '__' : ''}raw:${id || hashString(css)}`;
    const replace = id != null;
    if (target.mode === 'ssr') {
      target.collector.collectRawCSS(key, css, replace);
    } else {
      pushRSCCSS(target.cache, key, css, replace);
    }
    return;
  }

  // Client path
  if (!state) return;

  if (id) {
    const existing = state.entries.get(id);
    if (existing) {
      if (existing.css === css) return;
      existing.dispose();
    }

    const { dispose } = injectRawCSS(css, opts);
    state.entries.set(id, { css, dispose });
    if (deps) state.deps.set(id, deps);
  } else {
    const contentKey = hashString(css);
    if (state.dedup.has(contentKey)) return;
    state.dedup.add(contentKey);
    injectRawCSS(css, opts);
  }
}

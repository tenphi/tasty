import { getGlobalInjector } from '../config';
import { getStyleTarget, pushRSCCSS } from '../rsc-cache';
import type { RequestScope, StyleTarget } from '../rsc-cache';
import { createClientState } from '../utils/client-state';
import { hashString } from '../utils/hash';

import { runFactory } from './run-factory';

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

/** By the key of a slot, which owns one injection. Without an `id` it stays. */
const getClientSlots = /* @__PURE__ */ createClientState(
  () => new Map<string, ClientEntry>(),
);

/**
 * `useRawCSS()` without a framework: writes CSS text to the collector of a
 * server render, to the inline cache or to the page.
 *
 * @param scope - The request that renders now
 */
export function emitRawCSS(
  cssOrFactory: string | (() => string),
  depsOrOptions?: readonly unknown[] | RawCSSOptions,
  options?: RawCSSOptions,
  scope?: RequestScope,
): void {
  const target = getStyleTarget(scope);

  if (typeof cssOrFactory !== 'function') {
    writeRawCSS(
      target,
      cssOrFactory,
      depsOrOptions as RawCSSOptions | undefined,
    );
    return;
  }

  const deps = Array.isArray(depsOrOptions) ? depsOrOptions : undefined;
  const id = options?.id;
  if (!deps || !id) {
    writeRawCSS(target, cssOrFactory(), options);
    return;
  }

  runFactory(target, options.root, `raw:${id}`, deps, () =>
    writeRawCSS(target, cssOrFactory(), options),
  );
}

/** Returns the CSS that is on the page now. */
function writeRawCSS(
  target: StyleTarget,
  css: string,
  options?: RawCSSOptions,
): string {
  const id = options?.id;
  // A slot key (explicit `id`) replaces, matching client update tracking;
  // content-hashed keys only dedup.
  const key = `raw:${id || hashString(css)}`;

  if (target.mode !== 'client') {
    if (!css.trim()) return css;

    const replace = id != null;
    if (target.mode === 'ssr') {
      target.collector.collectRawCSS(key, css, replace);
    } else {
      pushRSCCSS(target.cache, key, css, replace);
    }
    return css;
  }

  const slots = getClientSlots(options?.root ?? document);
  const existing = slots.get(key);
  if (existing?.css === css) return css;
  existing?.dispose();

  // Without CSS, it only takes the old one away.
  const injector = getGlobalInjector();
  const dispose =
    injector.takeServerCSS(key, css, options?.root) ??
    injector.injectRawCSS(css, options).dispose;
  slots.set(key, { css, dispose });
  return css;
}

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

/** The CSS of each place on the page. Without an `id`, the CSS names its own. */
const getClientSlots = /* @__PURE__ */ createClientState(
  'raw',
  () => new Map<string, string>(),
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

  if (target.mode === 'client') {
    const slots = getClientSlots(options?.root ?? document);
    // Not the hash, because a render that changes nothing doesn't need it.
    const slot = id || css;
    if (slots.get(slot) === css) return css;
    slots.set(slot, css);
  } else if (!css.trim()) return css;

  // A slot key (explicit `id`) replaces, matching client update tracking;
  // content-hashed keys only dedup.
  const key = `raw:${id || hashString(css)}`;
  const replace = id != null;

  if (target.mode === 'client') {
    // Also empty CSS: it can take the place of what the server wrote.
    getGlobalInjector().injectRawCSS(css, options, key);
  } else if (target.mode === 'ssr') {
    target.collector.collectRawCSS(key, css, replace);
    target.collector.collectInternals({ defer: true });
  } else {
    pushRSCCSS(target.cache, key, css, replace);
  }
  return css;
}

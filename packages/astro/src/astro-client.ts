/**
 * Client-side cache hydration for Astro islands.
 *
 * Reads the class name list from `window.__TASTY__` (populated by
 * inline scripts emitted during SSR) and pre-populates the injector
 * so island hydration skips the style pipeline entirely.
 *
 * This module is browser-safe — it does NOT import node:async_hooks.
 *
 * Usage:
 * - Automatically injected by tastyIntegration() via injectScript('before-hydration')
 * - Can be imported manually: `import '@tastyle/astro/client'`
 */

import { hydrateTastyClasses } from '@tastyle/core/ssr/client';

interface PageStorage {
  __TASTY__?: string[];
  /** The injector of the page. An import would load the whole style engine. */
  __tastyle_injector__?: { destroy(): void };
}

if (typeof window !== 'undefined') {
  hydrateTastyClasses();

  // `<ClientRouter />` replaces the head, so the CSS of the last page is gone,
  // also what the browser wrote. The scripts of the new page run after this and
  // fill the list with its classes.
  document.addEventListener('astro:after-swap', () => {
    const storage = window as PageStorage;
    storage.__TASTY__ = [];
    storage.__tastyle_injector__?.destroy();
  });
}

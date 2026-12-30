/**
 * Client-side cache hydration for Astro islands.
 *
 * Reads the list of what the server wrote from `window.__TASTY__` (populated
 * by inline scripts emitted during SSR) and pre-populates the injector, so
 * that island hydration writes none of it again.
 *
 * This module is browser-safe — it does NOT import node:async_hooks.
 *
 * Usage:
 * - Automatically injected by tastyIntegration() via injectScript('before-hydration')
 * - Can be imported manually: `import '@tastyle/astro/client'`
 */

import { hydrateTastyClasses } from '@tastyle/core/ssr/client';

interface PageStorage {
  /** The injector of the page. An import would load the whole style engine. */
  __tastyle_injector__?: { destroy(): void };
}

if (typeof window !== 'undefined') {
  hydrateTastyClasses();

  // `<ClientRouter />` replaces the head, so what the browser wrote there is
  // gone. The script with the class names starts a new list by itself.
  document.addEventListener('astro:after-swap', () => {
    (window as PageStorage).__tastyle_injector__?.destroy();
  });
}

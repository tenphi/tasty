/**
 * Next.js integration for Tasty SSR.
 *
 * Provides TastyRegistry for App Router (streaming via useServerInsertedHTML).
 *
 * Import from '@tastyle/react/ssr/next'.
 */

'use client';

/// <reference path="./next-navigation.d.ts" />

import { createElement, Fragment, useState, type ReactNode } from 'react';
import { useServerInsertedHTML } from 'next/navigation';

import {
  getRuntimeConfigState,
  ServerStyleCollector,
} from '@tastyle/core/internal/ssr';
import { hydrateTastyClasses } from '@tastyle/core/ssr/client';

import { getTastySSRContext } from './context';

// Auto-hydrate on module load (client only).
// Reads the class name list from `window.__TASTY__` populated by streaming scripts.
if (typeof window !== 'undefined') {
  hydrateTastyClasses();
}

export interface TastyRegistryProps {
  children: ReactNode;
  /**
   * Whether to embed the class-list script for client hydration.
   * Set to false to skip class transfer (e.g. for CSP restrictions).
   * Without it, client components may re-inject CSS that already exists
   * in server-rendered `<style>` tags. Default: true.
   */
  transferCache?: boolean;
  /**
   * URL of a stylesheet containing Tasty's configured global CSS.
   * `withTastyNext()` sets this automatically. Pass false to disable it for
   * this registry, or a URL to use a manually generated stylesheet.
   */
  sharedStylesheet?: string | false;
}

/**
 * Next.js App Router registry for Tasty SSR.
 *
 * Wraps the component tree with a ServerStyleCollector and flushes
 * collected CSS into the HTML stream via useServerInsertedHTML.
 *
 * @example
 * ```tsx
 * // app/tasty-registry.tsx
 * 'use client';
 * import { TastyRegistry } from '@tastyle/react/ssr/next';
 * export default function TastyStyleRegistry({ children }) {
 *   return <TastyRegistry>{children}</TastyRegistry>;
 * }
 *
 * // app/layout.tsx
 * import TastyStyleRegistry from './tasty-registry';
 * export default function RootLayout({ children }) {
 *   return <html><body>
 *     <TastyStyleRegistry>{children}</TastyStyleRegistry>
 *   </body></html>;
 * }
 * ```
 */
export function TastyRegistry({
  children,
  transferCache = true,
  sharedStylesheet = process.env.TASTYLE_NEXT_SHARED_CSS_HREF,
}: TastyRegistryProps) {
  const [server] = useState(() => {
    // In the browser, Next.js replaces NEXT_RUNTIME with `''`. So its bundlers
    // drop this branch, and all of the style engine with it. In an installed
    // package they keep what is behind `typeof window`, which is here for jsdom.
    // The nonce is read here because its module brings the engine too.
    if (process.env.NEXT_RUNTIME !== '' && typeof window === 'undefined') {
      const collector = new ServerStyleCollector();

      // The generated stylesheet already contains configured global artifacts.
      // Mark that first batch as flushed so only request-specific styles stream.
      if (sharedStylesheet) {
        collector.collectInternals();
        collector.flushCSS();
      }

      return {
        collector,
        nonce: getRuntimeConfigState()?.nonce,
        isLinkMissing: Boolean(sharedStylesheet),
      };
    }

    return null;
  });

  useServerInsertedHTML(() => {
    if (!server) return null;

    const { collector, nonce } = server;

    // The styles of Server Components never get here, but they need the tokens
    // and the other globals of `configure()`. A page can have no other styles.
    collector.collectInternals();
    const css = collector.flushCSS();
    const classNames = collector.getRenderedClassNames();

    let linkEl = null;
    if (server.isLinkMissing) {
      server.isLinkMissing = false;
      linkEl = createElement('link', {
        key: 'tasty-shared-styles',
        rel: 'stylesheet',
        href: sharedStylesheet,
        'data-tastyle-ssr': '',
        nonce,
      });
    }

    if (!css) return linkEl;

    const styleEl = createElement('style', {
      key: 'tasty-ssr-styles',
      'data-tastyle-ssr': '',
      nonce,
      dangerouslySetInnerHTML: { __html: css },
    });

    if (!transferCache || classNames.length === 0) {
      return linkEl ? createElement(Fragment, null, linkEl, styleEl) : styleEl;
    }

    const classListJSON = classNames.map((n) => `"${n}"`).join(',');

    const scriptEl = createElement('script', {
      key: 'tasty-ssr-cache',
      nonce,
      dangerouslySetInnerHTML: {
        __html: `(window.__TASTY__=window.__TASTY__||[]).push(${classListJSON})`,
      },
    });

    return createElement(Fragment, null, linkEl, styleEl, scriptEl);
  });

  return createElement(
    getTastySSRContext(),
    { value: server?.collector ?? null },
    children,
  );
}

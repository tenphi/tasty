/**
 * Next.js integration for Tasty SSR.
 *
 * Provides TastyRegistry for App Router (streaming via useServerInsertedHTML).
 *
 * Import from '@tenphi/tasty/ssr/next'.
 */

'use client';

/// <reference path="./next-navigation.d.ts" />

import { createElement, Fragment, useState, type ReactNode } from 'react';
import { useServerInsertedHTML } from 'next/navigation';

import { getRuntimeConfigState } from '../config-resources';
import { ServerStyleCollector } from './collector';
import { getTastySSRContext } from './context';
import { hydrateTastyClasses } from './hydrate';
import { registerRegistryCollector } from './ssr-collector-ref';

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
 * import { TastyRegistry } from '@tenphi/tasty/ssr/next';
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
  sharedStylesheet = process.env.TASTY_NEXT_SHARED_CSS_HREF,
}: TastyRegistryProps) {
  const isClient = typeof window !== 'undefined';

  const [collector] = useState(() => {
    if (isClient) return null;

    const instance = new ServerStyleCollector();

    // `tasty()` and `useStyles()` read the context below; the plain style
    // functions find the collector through the request this binds it to.
    registerRegistryCollector(instance);

    // The generated stylesheet already contains configured global artifacts.
    // Mark that first batch as flushed so only request-specific styles stream.
    if (sharedStylesheet) {
      instance.collectInternals();
      instance.flushCSS();
    }

    return instance;
  });
  const [streamState] = useState(() => ({ sharedStylesheetFlushed: false }));
  const nonce = getRuntimeConfigState()?.nonce;

  useServerInsertedHTML(() => {
    if (!collector) return null;

    const css = collector.flushCSS();
    const classNames = collector.getRenderedClassNames();

    let linkEl = null;
    if (sharedStylesheet && !streamState.sharedStylesheetFlushed) {
      streamState.sharedStylesheetFlushed = true;
      linkEl = createElement('link', {
        key: 'tasty-shared-styles',
        rel: 'stylesheet',
        href: sharedStylesheet,
        'data-tasty-ssr': '',
        nonce,
      });
    }

    if (!css) return linkEl;

    const styleEl = createElement('style', {
      key: 'tasty-ssr-styles',
      'data-tasty-ssr': '',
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
    getTastySSRContext().Provider,
    { value: collector },
    children,
  );
}

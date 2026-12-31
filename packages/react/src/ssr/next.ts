/**
 * Next.js integration for Tasty SSR.
 *
 * Provides TastyRegistry for App Router (streaming via useServerInsertedHTML).
 *
 * Import from '@tastyle/react/ssr/next'.
 */

'use client';

/// <reference path="./next-navigation.d.ts" />

import { createElement, Fragment, use, useState, type ReactNode } from 'react';
import {
  ServerInsertedHTMLContext,
  useServerInsertedHTML,
} from 'next/navigation';

import {
  getRuntimeConfigState,
  ServerStyleCollector,
} from '@tastyle/core/internal/ssr';
import { hydrateTastyClasses } from '@tastyle/core/ssr/client';

import { getTastySSRContext, nonceStyles } from './context';

// Auto-hydrate on module load (client only).
// Reads the list in `window.__TASTY__` that the streaming scripts fill.
if (typeof window !== 'undefined') {
  hydrateTastyClasses();
}

interface RegistryServer {
  collector: ServerStyleCollector;
  nonce?: string;
  /** The CSS of `configure()`, for the page that doesn't have it yet. */
  configuredCSS: string;
  isPageStart: boolean;
  /** What `NonceStyle` adds, by `href`, and how many of them are written. */
  nonceStyles: Map<string, string>;
  written: number;
}

/**
 * By the function that Next.js gives to every render of a response. It renders
 * a static shell twice, and writes what both inserted.
 */
const servers = new WeakMap<object, RegistryServer>();

/**
 * With `cacheComponents`, a request continues the page that the build started.
 * `TastyRegistry` renders again for it, but not this element, which the build
 * completed. So the registry knows which of them it renders for.
 */
function PageStart({ server }: { server: RegistryServer }): null {
  server.isPageStart = true;
  return null;
}

export interface TastyRegistryProps {
  children: ReactNode;
  /**
   * Whether to embed the script that lists the classes and the at-rules of the
   * page for client hydration. Set to false to skip it (e.g. for CSP
   * restrictions).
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
  // Next.js doesn't document the context, so it may be missing one day.
  const response = ServerInsertedHTMLContext && use(ServerInsertedHTMLContext);

  const [{ server, pageStart }] = useState(() => {
    // In the browser, Next.js replaces NEXT_RUNTIME with `''`. So its bundlers
    // drop this branch, and all of the style engine with it. In an installed
    // package they keep what is behind `typeof window`, which is here for jsdom.
    // The nonce is read here because its module brings the engine too.
    if (process.env.NEXT_RUNTIME !== '' && typeof window === 'undefined') {
      const known = response && servers.get(response);
      if (known) return { server: known };

      // The configured CSS comes first and apart, as in the shared stylesheet:
      // the styles of a page win over it.
      const collector = new ServerStyleCollector();
      collector.collectInternals();
      const created: RegistryServer = {
        collector,
        nonce: getRuntimeConfigState()?.nonce,
        configuredCSS: collector.flushCSS(),
        isPageStart: false,
        nonceStyles: new Map(),
        written: 0,
      };
      nonceStyles.set(collector, created.nonceStyles);
      if (response) servers.set(response, created);

      return {
        server: created,
        pageStart: createElement(PageStart, { server: created }),
      };
    }

    return {};
  });

  useServerInsertedHTML(() => {
    // The bundlers of Next.js drop the rest for the browser, as above.
    if (process.env.NEXT_RUNTIME === '' || !server) return null;

    const { collector, nonce } = server;
    const css = collector.flushCSS();
    const names = transferCache ? collector.getRenderedClassNames() : [];

    let configuredEl = null;
    if (server.isPageStart) {
      server.isPageStart = false;
      configuredEl = sharedStylesheet
        ? createElement('link', {
            rel: 'stylesheet',
            href: sharedStylesheet,
            'data-tastyle-ssr': '',
            nonce,
          })
        : createStyle(server.configuredCSS, nonce);
    }

    let nonceEl = null;
    if (server.nonceStyles.size > server.written) {
      const added = [...server.nonceStyles].slice(server.written);
      const hrefs = added.map(([href]) => href);
      server.written = server.nonceStyles.size;
      // By this attribute, `NonceStyle` finds them in the browser.
      nonceEl = createStyle(
        added.map(([, text]) => text).join('\n'),
        nonce,
        hrefs.join(' '),
      );
      if (transferCache) names.push(...hrefs);
    }

    // Without new CSS, it can list what is in the configured CSS.
    const scriptEl =
      names.length > 0 &&
      createElement('script', {
        nonce,
        dangerouslySetInnerHTML: {
          __html: `(window.__TASTY__=window.__TASTY__||[]).push(${names.map((name) => `"${name}"`).join(',')})`,
        },
      });

    return createElement(
      Fragment,
      null,
      configuredEl,
      nonceEl,
      css && createStyle(css, nonce),
      scriptEl,
    );
  });

  return createElement(
    getTastySSRContext(),
    { value: server?.collector ?? null },
    pageStart,
    children,
  );
}

/** React escapes a `</style` in the CSS, such as one in an SVG in a data URL. */
function createStyle(css: string, nonce?: string, hrefs?: string): ReactNode {
  return createElement(
    'style',
    { 'data-tastyle-ssr': '', 'data-href': hrefs, nonce },
    css,
  );
}

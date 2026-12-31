/**
 * Astro integration for Tasty SSR.
 *
 * Provides:
 * - tastyIntegration() — Astro Integration API (recommended)
 * - tastyMiddleware()  — manual middleware for advanced composition
 *
 * Import from '@tastyle/astro'.
 */

import { fileURLToPath } from 'node:url';

import {
  getSSRCollector,
  registerSSRCollectorGetterGlobal,
  runWithCollector,
} from '@tastyle/core/internal/async-storage';
import {
  getRuntimeConfigState,
  hasConfiguredStyles,
  ServerStyleCollector,
} from '@tastyle/core/internal/ssr';

import { createExtractionMetadata, extractAstroCSS } from './astro-extraction';
import { CLASS_LIST } from './class-list';
import {
  createSetupPlugin,
  SETUP_MIDDLEWARE,
  SETUP_MODULE,
} from './setup-module';
import { findTastyDependents, TASTY_PACKAGE } from './tasty-dependents';

// Wire up ALS-based collector discovery so computeStyles() can find
// the collector set by tastyMiddleware's runWithCollector().
// Uses globalThis so the getter is visible across Astro's separate
// module graphs (middleware vs page components).
registerSSRCollectorGetterGlobal(getSSRCollector);

export interface TastyMiddlewareOptions {
  /**
   * Whether to embed the script that lists the classes and the at-rules of the
   * page for client hydration. Set to false to skip it (e.g. for CSP
   * restrictions).
   * Without it, client components may re-inject CSS that already exists
   * in server-rendered `<style>` tags. Default: true.
   */
  transferCache?: boolean;
}

/**
 * In the path of each `server:defer` request, and so in the HTML of a page with
 * such a component.
 */
const SERVER_ISLANDS = '/_server-islands/';

const STYLE_TAG = '<style data-tastyle-ssr';

interface InternalTastyMiddlewareOptions extends TastyMiddlewareOptions {
  extractionMetadata?: boolean;
}

/**
 * Create an Astro middleware that collects Tasty styles during SSR.
 *
 * All React components rendered during the request will have their
 * computeStyles() calls captured by the collector via AsyncLocalStorage.
 * After rendering, the middleware injects the collected CSS into </head>.
 *
 * @example Manual middleware setup
 * ```ts
 * // src/middleware.ts
 * import { tastyMiddleware } from '@tastyle/astro';
 * export const onRequest = tastyMiddleware();
 * ```
 *
 * @example Composing with other middleware
 * ```ts
 * // src/middleware.ts
 * import { sequence } from 'astro:middleware';
 * import { tastyMiddleware } from '@tastyle/astro';
 *
 * export const onRequest = sequence(
 *   tastyMiddleware(),
 *   myOtherMiddleware,
 * );
 * ```
 */
export function tastyMiddleware(options?: TastyMiddlewareOptions) {
  const internalOptions = options as InternalTastyMiddlewareOptions | undefined;
  return async (
    context: { isPrerendered?: boolean; url?: URL },
    next: () => Promise<Response>,
  ): Promise<Response> => {
    const transferCache = options?.transferCache ?? true;
    const extractionMetadata =
      internalOptions?.extractionMetadata === true &&
      context.isPrerendered === true;
    const collector = new ServerStyleCollector();

    // The HTML of a `server:defer` component comes into the page later. The CSS
    // of the configuration in it would win over the global styles of the page.
    if (context.url?.pathname.includes(SERVER_ISLANDS)) {
      collector.collectInternals();
      collector.flushCSS();
    }

    // Run the entire request — including body stream consumption — inside
    // the ALS context so that components rendering lazily during stream
    // reads can still find the collector via getSSRCollector().
    let html: string | undefined;
    const response = await runWithCollector(
      collector,
      async (): Promise<Response> => {
        const response = await next();
        const body = response.body;

        // Only process HTML responses. Reading a non-HTML body (e.g. an
        // image, font, or JSON endpoint) as UTF-8 text corrupts binary
        // payloads: every byte >= 0x80 is decoded to U+FFFD and re-encoded
        // as EF BF BD. Pass anything that isn't HTML straight through.
        const contentType = response.headers.get('content-type') ?? '';
        if (!body || !contentType.includes('text/html')) return response;

        const reader = body.pipeThrough(new TextDecoderStream()).getReader();
        const parts: string[] = [];
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          parts.push(value);
        }
        html = parts.join('');
        return response;
      },
    );

    if (html === undefined) return response;
    // The status, its text and the headers come from the response of the page.
    if (!html) return new Response(null, response);

    // A page has the CSS of the configuration, also when none of its components
    // has styles. Only a partial is no document. After `Astro.rewrite()`, the
    // middleware runs inside of another run, and the page has its tag already.
    if (
      !html.includes(STYLE_TAG) &&
      (html.includes(SERVER_ISLANDS) ||
        (/<(?:!doctype|html)\b/i.test(html) && hasConfiguredStyles()))
    ) {
      collector.collectInternals();
    }

    const css = collector.flushCSS();
    if (!css) return new Response(html, response);

    const nonce = getRuntimeConfigState()?.nonce;
    const nonceAttr = nonce ? ` nonce="${nonce}"` : '';
    const styleTag = `${STYLE_TAG}${nonceAttr}>${css}</style>`;
    const metadataTag = extractionMetadata
      ? createExtractionMetadata(collector.getArtifacts())
      : '';

    let cacheTag = '';
    if (transferCache) {
      const names = collector.getRenderedClassNames();
      if (names.length > 0) {
        const list = names.map((name) => `"${name}"`).join(',');
        // The router of Astro runs a script again only with the attribute, and
        // the last page can have the same names.
        cacheTag = `<script data-astro-rerun${nonceAttr}>${CLASS_LIST}.push(${list})</script>`;
      }
    }

    const injection = styleTag + metadataTag + cacheTag;
    // Astro adds no `<head>` to a page without one. The browser does, but it
    // reads a doctype only at the start, and the charset, which Astro adds to
    // Markdown, has to be in the first 1024 bytes.
    const start = /^\s*<!doctype[^>]*>(?:\s*<meta charset[^>]*>)?/i;
    const index = html.includes('</head>')
      ? html.indexOf('</head>')
      : (start.exec(html)?.[0].length ?? 0);
    html = html.slice(0, index) + injection + html.slice(index);

    const result = new Response(html, response);
    result.headers.delete('content-length');
    return result;
  };
}

// ============================================================================
// Astro Integration API
// ============================================================================

/**
 * Package subpaths of the middleware entrypoints registered by
 * `tastyIntegration()`.
 *
 * These must be bare specifiers rather than
 * `new URL('./astro-middleware.js', import.meta.url)`. The bundler is free to
 * hoist `tastyIntegration` into a shared chunk at a different directory depth
 * than `dist/`, which makes a relative URL resolve to a file that does not
 * exist and breaks the build for every consumer. A package subpath is resolved
 * by the consumer through our `exports` map, so it never depends on the
 * chunk layout.
 *
 * There are separate entrypoints instead of one parameterised entrypoint because
 * `addMiddleware()` cannot pass options: the integration runs when the Astro
 * config is loaded, while the middleware module is evaluated in the server
 * runtime — a different process for built output — so module-level state set
 * by the integration is not visible to the middleware.
 */
const MIDDLEWARE_ENTRYPOINT = '@tastyle/astro/middleware';
const MIDDLEWARE_ENTRYPOINT_STATIC = '@tastyle/astro/middleware-static';
const MIDDLEWARE_ENTRYPOINT_EXTRACT = '@tastyle/astro/middleware-extract';
const MIDDLEWARE_ENTRYPOINT_EXTRACT_STATIC =
  '@tastyle/astro/middleware-extract-static';

/** Reads the list of the server before the first island hydrates. */
const CLIENT_MODULE = '@tastyle/astro/client';

export interface TastyIntegrationCSSOptions {
  /**
   * CSS delivery mode. Extraction only applies to prerendered builds.
   * Extracted CSS preserves resource URLs verbatim, so use absolute URLs or
   * data URLs. Root-relative URLs are also supported unless `assetsPrefix`
   * sends CSS to an external origin. The build rejects resource URLs whose
   * targets would change after extraction.
   */
  mode?: 'inline' | 'extract';
}

export interface TastyIntegrationOptions {
  /**
   * Enable island hydration support.
   *
   * When `true` (default): injects a client hydration script via
   * `injectScript('before-hydration')` and sets `transferCache: true`
   * on the middleware. Islands don't write the CSS of the page again.
   *
   * When `false`: no client JS is shipped and `transferCache` is set
   * to `false`. Use this for fully static sites without `client:*`
   * directives.
   */
  islands?: boolean;
  /**
   * The module that calls `configure()`: a path from the root of the project,
   * such as `./src/tasty-setup.ts`, an alias, or the name of a package.
   *
   * It loads before anything renders on the server, and before the first
   * island hydrates in the browser, so no page and no island has to import it.
   * A page without islands doesn't load it in the browser.
   */
  setup?: string | URL;
  /** Configure inline or build-wide extracted CSS delivery. */
  css?: TastyIntegrationCSSOptions;
}

/** The options of an environment of Vite that the integration reads. */
interface EnvironmentOptions {
  optimizeDeps?: { noDiscovery?: boolean };
}

/**
 * Astro integration that automatically sets up Tasty SSR.
 *
 * Registers middleware for cross-component CSS deduplication and
 * optionally injects a client hydration script for island support.
 *
 * @example Basic setup (with islands)
 * ```ts
 * // astro.config.mjs
 * import { tastyIntegration } from '@tastyle/astro';
 *
 * export default defineConfig({
 *   integrations: [tastyIntegration()],
 * });
 * ```
 *
 * @example Static-only (no client JS)
 * ```ts
 * // astro.config.mjs
 * import { tastyIntegration } from '@tastyle/astro';
 *
 * export default defineConfig({
 *   integrations: [tastyIntegration({ islands: false })],
 * });
 * ```
 */
export function tastyIntegration(options?: TastyIntegrationOptions) {
  const { islands = true, setup } = options ?? {};
  const cssMode = options?.css?.mode ?? 'inline';
  let base = '/';
  let assets = '_astro';
  let assetsPrefix: string | Record<string, string> | undefined;
  let site: URL | undefined;

  return {
    name: '@tastyle/astro',
    hooks: {
      'astro:config:setup': ({
        addMiddleware,
        command,
        config,
        injectScript,
        updateConfig,
      }: {
        addMiddleware: (middleware: {
          entrypoint: string | URL;
          order: 'pre' | 'post';
        }) => void;
        command: 'dev' | 'build' | 'preview' | 'sync';
        config: { root: URL; srcDir: URL };
        injectScript: (
          stage: 'head-inline' | 'before-hydration' | 'page' | 'page-ssr',
          content: string,
        ) => void;
        updateConfig: (config: { vite: Record<string, unknown> }) => unknown;
      }) => {
        const middleware =
          cssMode === 'extract'
            ? islands
              ? MIDDLEWARE_ENTRYPOINT_EXTRACT
              : MIDDLEWARE_ENTRYPOINT_EXTRACT_STATIC
            : islands
              ? MIDDLEWARE_ENTRYPOINT
              : MIDDLEWARE_ENTRYPOINT_STATIC;

        if (setup) {
          const plugin = createSetupPlugin({
            setup,
            middleware,
            root: config.root,
            srcDir: config.srcDir,
          });
          updateConfig({ vite: { plugins: [plugin] } });

          // Astro puts the CSS files that the module imports only on a page
          // that loads it. The middleware loads it too: a request for a
          // `server:defer` component loads no page.
          injectScript('page-ssr', `import "${SETUP_MODULE}";`);
        }

        // A server build leaves an installed package external, but bundles one
        // that only a linked package lists. Bundle Tasty and all that imports
        // it, or some components run a second copy of Tasty, without the
        // configuration and the nonce of the first.
        const resolve = command === 'build' && {
          noExternal: [
            TASTY_PACKAGE,
            ...findTastyDependents(fileURLToPath(config.root)),
          ],
        };
        updateConfig({
          vite: {
            plugins: [
              {
                name: '@tastyle/astro/bundle',
                // Astro 6 drops the option `environments` of its own ones.
                configEnvironment(name: string, options: EnvironmentOptions) {
                  if (name === 'client') return null;
                  if (resolve) return { resolve };
                  // The dev server of Cloudflare optimizes the packages for the
                  // server too, but finds the middleware only with a request.
                  // It then starts again, and that page has two copies of Tasty.
                  return options.optimizeDeps?.noDiscovery === false
                    ? { optimizeDeps: { include: [middleware] } }
                    : null;
                },
              },
            ],
          },
        });

        addMiddleware({
          entrypoint: setup ? SETUP_MIDDLEWARE : middleware,
          order: 'pre',
        });

        if (islands) {
          injectScript('before-hydration', `import "${CLIENT_MODULE}";`);
          // The dev server finds an injected import only when a page runs it.
          // It then optimizes the packages again, and until a reload the page
          // can have two copies of Tasty.
          updateConfig({
            vite: { optimizeDeps: { include: [CLIENT_MODULE] } },
          });
          if (setup) {
            injectScript('before-hydration', `import "${SETUP_MODULE}";`);
          }
        }
      },
      'astro:config:done': ({
        config,
      }: {
        config: {
          base?: string;
          site?: string;
          build?: {
            assets?: string;
            assetsPrefix?: string | Record<string, string>;
          };
        };
      }) => {
        base = config.base ?? '/';
        assets = config.build?.assets ?? '_astro';
        assetsPrefix = config.build?.assetsPrefix;
        site = config.site ? new URL(config.site) : undefined;
      },
      'astro:build:done': async ({ dir }: { dir: URL }) => {
        if (cssMode !== 'extract') return;
        await extractAstroCSS({ dir, base, assets, assetsPrefix, site });
      },
    },
  };
}

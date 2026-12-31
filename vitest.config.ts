import { playwright } from '@vitest/browser-playwright';
import { defaultExclude, defineConfig } from 'vitest/config';

import { alias } from './vitest.aliases.ts';

/**
 * Suites that need a **real CSS engine**.
 *
 * Tasty compiles to CSS, so anything that observes the CSSOM — `insertRule`
 * acceptance, `cssText` round-tripping, `@property` / `@function` /
 * `@keyframes` support, `adoptedStyleSheets`, computed styles, the cascade —
 * can only be verified against a browser. jsdom and happy-dom reject or
 * silently mangle most modern at-rules, which used to force these suites to
 * assert on injected text instead of on what the engine actually accepted.
 *
 * Everything not listed here runs in plain Node: the parser, style handlers,
 * the pipeline, SSR string output, and the Babel extractor are pure logic and
 * pay no DOM startup cost.
 *
 * Rule of thumb for new tests: if it touches `document`, renders React, or
 * asserts on CSS the browser parsed, add it here. A DOM test left in the Node
 * project fails loudly with `document is not defined` rather than silently
 * passing.
 */
const BROWSER_TESTS = [
  // Every React-rendering suite (all `.test.tsx` files).
  'packages/*/src/**/*.test.tsx',
  // Runtime CSS injection: sheet management, GC, ref counting, at-rules.
  'packages/core/src/injector/**/*.test.ts',
  // Style-injecting hooks (useKeyframes, useGlobalStyles, …).
  'packages/react/src/hooks/**/*.test.ts',
  // CSS @function support and its polyfill.
  'packages/core/src/functions/**/*.test.ts',
  // At-rule injection.
  'packages/core/src/counter-style/counter-style.test.ts',
  'packages/core/src/font-face/font-face.test.ts',
  'packages/core/src/keyframes/keyframes.test.ts',
  // Engine-observed style output.
  'packages/core/src/parser/case-browser.test.ts',
  'packages/core/src/parser/hostile-browser.test.ts',
  'packages/core/src/styles/colors-browser.test.ts',
  'packages/core/src/styles/numbers-browser.test.ts',
  'packages/core/src/styles/transition-browser.test.ts',
  'packages/core/src/chunks/chunk-predefined-states.test.ts',
  // Asks the browser which properties a shorthand sets.
  'packages/core/src/chunks/longhands.test.ts',
  'packages/core/src/pipeline/state-priority*.test.ts',
  'packages/core/src/pipeline/queries-browser.test.ts',
  // Compares `$` with a nested rule of CSS.
  'packages/core/src/pipeline/sub-element-selector-browser.test.ts',
  'packages/core/src/compute-styles.test.ts',
  'packages/core/src/config.test.ts',
  'packages/core/src/rsc-cache.test.ts',
  'packages/core/src/test/vue/browser.test.ts',
  'packages/compiler/src/static/inject.test.ts',
  // The browser says which rules it takes.
  'packages/core/src/ssr/format-property.test.ts',
  // SSR hydration reads styles back out of the document.
  'packages/core/src/ssr/ssr.test.ts',
  // They compare a server render against a client one, so they need both.
  'packages/core/src/ssr/keyframes-parity.test.ts',
  'packages/core/src/ssr/property-parity.test.ts',
  'packages/core/src/ssr/property-values.test.ts',
  'packages/core/src/ssr/replaced-styles.test.ts',
  // Extracted shared/page stylesheet ordering needs the cascade engine.
  'packages/astro/src/astro-extraction-browser.test.ts',
  // Writes styles to a page that changes.
  'packages/astro/src/astro-client.test.ts',
];

/**
 * Benchmarks are split along the same line, but run them one project at a time
 * — `pnpm bench` and `pnpm bench:browser`. A bare `vitest bench` runs both
 * concurrently, and the browser competing for CPU depresses the Node pipeline
 * numbers. Vitest runs each project's benchmarks in a derived project named
 * `<name> (bench)` — `node (bench)` and `browser (chromium) (bench)`, after
 * the browser instance — which is what those scripts select. The focused
 * production-browser benchmarks use a separate config so they can load
 * production React without changing the browser test environment.
 */
export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: {
          name: 'node',
          globals: true,
          environment: 'node',
          include: [
            'packages/*/src/**/*.test.{ts,tsx}',
            'tests/**/*.test.ts',
            'scripts/**/*.test.mjs',
          ],
          exclude: [
            ...defaultExclude,
            ...BROWSER_TESTS,
            // The plugin has a config of its own.
            'packages/eslint-plugin/**',
          ],
          benchmark: {
            include: ['packages/*/src/**/*.bench.{ts,tsx}'],
            // Every `.bench.tsx` renders React, and the injection benchmark
            // writes to a real stylesheet; all of them need a browser.
            exclude: [
              ...defaultExclude,
              'packages/*/src/**/*.bench.tsx',
              'packages/core/src/tasty-injection.bench.ts',
            ],
            // Vite's module runner reads every imported binding through an
            // export getter, as it did when the published numbers were taken.
            // The tracker behind this warning counts each of those reads, which
            // adds its own cost to every iteration, so keep it off.
            suppressExportGetterWarnings: true,
          },
        },
      },
      {
        resolve: { alias },
        test: {
          name: 'browser',
          globals: true,
          include: BROWSER_TESTS,
          setupFiles: ['packages/react/src/test/setup-browser.ts'],
          benchmark: {
            include: ['packages/react/src/tasty.bench.tsx'],
          },
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            // Failure screenshots are noise for a CSS library: the assertion
            // message already carries the CSS text.
            screenshotFailures: false,
            viewport: { width: 1280, height: 800 },
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});

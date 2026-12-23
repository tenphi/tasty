import { defineConfig } from 'tsdown';
import type { UserConfig } from 'tsdown';

const isSourceModule = (id: string, pattern: RegExp): boolean =>
  /[\\/]src[\\/]/.test(id) &&
  !/\.d\.[cm]?ts(?:$|\?)/.test(id) &&
  pattern.test(id);

const sharedConfig = {
  entry: {
    index: 'packages/react/src/index.ts',
    'core/index': 'packages/core/src/index.ts',
    'static/index': 'packages/compiler/src/static/index.ts',
    'static/inject': 'packages/compiler/src/static/inject.ts',
    'zero/index': 'packages/compiler/src/zero/index.ts',
    'zero/babel': 'packages/compiler/src/zero/babel.ts',
    'zero/next': 'packages/compiler/src/zero/next.ts',
    'ssr/index': 'packages/core/src/ssr/index.ts',
    'ssr/next': 'packages/react/src/ssr/next.ts',
    'ssr/next-config': 'packages/compiler/src/ssr/next-config.ts',
    'ssr/astro': 'packages/astro/src/astro.ts',
    'ssr/astro-middleware': 'packages/astro/src/astro-middleware.ts',
    'ssr/astro-middleware-static':
      'packages/astro/src/astro-middleware-static.ts',
    'ssr/astro-middleware-extract':
      'packages/astro/src/astro-middleware-extract.ts',
    'ssr/astro-middleware-extract-static':
      'packages/astro/src/astro-middleware-extract-static.ts',
    'ssr/astro-client': 'packages/astro/src/astro-client.ts',
    'ssr/client': 'packages/core/src/ssr/client.ts',
  },
  format: 'esm',
  outDir: 'dist',
  external: [
    'fs',
    'path',
    'crypto',
    'module',
    'url',
    'node:async_hooks',
    'node:crypto',
    'node:fs',
    'node:fs/promises',
    'node:module',
    'node:path',
    'node:url',
    'next/navigation',
  ],
  platform: 'browser',
  // Preserve the consumer's environment; the browser preset otherwise folds
  // NODE_ENV to "development" while publishing the library.
  define: { 'process.env.NODE_ENV': 'process.env.NODE_ENV' },
  target: 'es2022',
  sourcemap: true,
} satisfies UserConfig;

export default defineConfig([
  {
    ...sharedConfig,
    name: 'runtime',
    dts: false,
    clean: true,
    inputOptions: {
      preserveEntrySignatures: 'allow-extension',
    },
    outputOptions: {
      chunkFileNames: 'chunks/[name]-[hash].js',
      comments: {
        legal: true,
        annotation: true,
        jsdoc: false,
      },
      codeSplitting: {
        // Keep the published build compact while preserving meaningful
        // tree-shaking boundaries for consumers that import a narrow API.
        includeDependenciesRecursively: false,
        groups: [
          {
            name: 'debug',
            test: (id) => isSourceModule(id, /[\\/]debug\.ts$/),
            priority: 100,
          },
          {
            name: 'runtime-state',
            test: (id) =>
              isSourceModule(
                id,
                /[\\/](?:config-resources|ssr[\\/]ssr-collector-ref)\.ts$/,
              ),
            priority: 97,
          },
          {
            name: 'build-config',
            test: (id) => isSourceModule(id, /[\\/]zero[\\/]config\.ts$/),
            priority: 96,
          },
          {
            name: 'zero-engine',
            test: (id) =>
              isSourceModule(id, /[\\/]zero[\\/](?:css-writer|extractor)\.ts$/),
            priority: 95,
          },
          {
            name: 'hydration',
            test: (id) =>
              isSourceModule(
                id,
                /[\\/](?:injector[\\/](?:global-state|types)|ssr[\\/]hydrate)\.ts$/,
              ),
            priority: 94,
          },
          {
            name: 'config-engine',
            test: (id) =>
              isSourceModule(
                id,
                /[\\/](?:config-normalize\.ts|utils[\\/](?:resolve-recipes-core|typography)\.ts)$/,
              ),
            priority: 93,
          },
          {
            name: 'react-runtime',
            test: (id) =>
              isSourceModule(
                id,
                /[\\/](?:tasty\.tsx|batch-provider\.tsx|hooks[\\/].+|ssr[\\/]context\.ts|utils[\\/](?:get-display-name|is-valid-element-type)\.ts)$/,
              ),
            priority: 90,
          },
          {
            name: 'shared-utils',
            test: (id) =>
              isSourceModule(
                id,
                /[\\/]utils[\\/](?:is-dev-env|is-selector|merge-styles|warnings)\.ts$/,
              ),
            priority: 85,
          },
          {
            name: 'dsl',
            test: (id) =>
              isSourceModule(
                id,
                /[\\/](?:parser[\\/].+|plugins[\\/].+|utils[\\/](?:color-math|color-space|colors|function-color|selector-transform|string|styles)\.ts)$/,
              ),
            priority: 80,
          },
          {
            name: 'css-definitions',
            test: (id) =>
              isSourceModule(
                id,
                /[\\/](?:(?:functions|keyframes|properties|font-face|counter-style)[\\/].+|ssr[\\/](?:artifacts|format-global-rules|format-keyframes|format-property|format-rules)\.ts|utils[\\/](?:hash|name-prefix)\.ts)$/,
              ),
            priority: 75,
          },
          {
            name: 'style-engine',
            test: (id) =>
              isSourceModule(
                id,
                /[\\/](?:config-state\.ts|(?:styles|chunks|pipeline|states)[\\/].+|utils[\\/]case-converter\.ts)$/,
              ),
            priority: 70,
          },
          {
            name: 'runtime-engine',
            // Hook-free computation and prop helpers belong with the core
            // runtime so the core entry does not load components and hooks.
            test: (id) =>
              isSourceModule(
                id,
                /(?:[\\/]src[\\/](?:config|compute-styles|rsc-cache)\.ts(?:$|\?)|[\\/](?:prop-handlers\.ts|injector[\\/].+|ssr[\\/]collect-auto-properties\.ts|utils[\\/](?:client-state|deps-equal|filter-base-props|has-keys|mod-attrs|process-tokens|resolve-recipes|typography)\.ts)$)/,
              ),
            priority: 60,
          },
        ],
      },
    },
  },
  {
    ...sharedConfig,
    name: 'declarations',
    dts: { emitDtsOnly: true },
    clean: false,
  },
]);

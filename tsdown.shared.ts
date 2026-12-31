import { readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { resolve } from 'node:path';

import { defineConfig } from 'tsdown';
import type { UserConfig } from 'tsdown';

/** `./dist/ssr/next.js` of a package's `exports` is built from `src/ssr/next.ts`. */
function packageEntries(packageDir: string): Record<string, string> {
  const { exports } = JSON.parse(
    readFileSync(resolve(packageDir, 'package.json'), 'utf8'),
  ) as { exports: Record<string, string | { import: string }> };

  return Object.fromEntries(
    Object.values(exports)
      .filter((target) => typeof target !== 'string')
      .map((target) => {
        const name = target.import.replace(/^\.\/dist\/|\.js$/g, '');
        return [name, `src/${name}.ts`];
      }),
  );
}

/**
 * The build of a package, in two passes: JavaScript, then declarations. The
 * entries are the `exports` of its package.json, and its dependencies and peers
 * stay imports.
 *
 * `chunks` names the files that share a chunk: a pattern for the end of a path
 * in `src/`, the first match wins. Without it, Rolldown chooses the chunks.
 *
 * `files` names the files in `src/` that are no entry, and have to be a file in
 * `dist/` too: one that starts with `'use client'`, or Rolldown drops the
 * directive, and one that is loaded by its path, such as a loader.
 */
export function definePackage(
  packageDir: string,
  chunks: Record<string, RegExp> = {},
  files: string[] = [],
) {
  const shared = {
    cwd: packageDir,
    entry: packageEntries(packageDir),
    tsconfig: resolve(import.meta.dirname, 'tsconfig.base.json'),
    format: 'esm',
    outDir: 'dist',
    deps: { neverBundle: [/^node:/, ...builtinModules] },
    platform: 'browser',
    // Preserve the consumer's environment; the browser preset otherwise folds
    // NODE_ENV to "development" while publishing the library.
    define: { 'process.env.NODE_ENV': 'process.env.NODE_ENV' },
    target: 'es2022',
    sourcemap: true,
  } satisfies UserConfig;

  const names = Object.keys(chunks);

  return defineConfig([
    {
      ...shared,
      name: 'runtime',
      entry: {
        ...shared.entry,
        ...Object.fromEntries(files.map((name) => [name, `src/${name}.ts`])),
      },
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
        codeSplitting: names.length === 0 || {
          // Keep the published build compact while preserving meaningful
          // tree-shaking boundaries for consumers that import a narrow API.
          includeDependenciesRecursively: false,
          groups: names.map((name, index) => ({
            name,
            test: (id) =>
              /[\\/]src[\\/]/.test(id) &&
              !/\.d\.[cm]?ts(?:$|\?)/.test(id) &&
              chunks[name].test(id),
            priority: names.length - index,
          })),
        },
      },
    },
    {
      ...shared,
      name: 'declarations',
      dts: { dtsOnly: true },
      clean: false,
    },
  ]);
}

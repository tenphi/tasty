#!/usr/bin/env node
/**
 * Smoke-test the emitted package graph rather than the source graph.
 *
 * Manual chunking can turn a harmless source-level cycle into an ESM temporal
 * dead zone. Unit tests import source modules, so only loading the built entry
 * points catches that class of packaging failure.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';

const distDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');

// `ssr/next.js` is the sole exception: loading it directly requires the
// framework-owned `next/navigation` peer that is intentionally not installed.
const entries = [
  'index.js',
  'core/index.js',
  'static/index.js',
  'static/inject.js',
  'zero/index.js',
  'zero/babel.js',
  'zero/next.js',
  'ssr/index.js',
  'ssr/next-config.js',
  'ssr/astro.js',
  'ssr/astro-client.js',
  'ssr/client.js',
  'ssr/astro-middleware.js',
  'ssr/astro-middleware-static.js',
  'ssr/astro-middleware-extract.js',
  'ssr/astro-middleware-extract-static.js',
];

const expectedChunks = [
  'build-config-',
  'config-engine-',
  'css-definitions-',
  'debug-',
  'dsl-',
  'hydration-',
  'react-runtime-',
  'runtime-engine-',
  'runtime-state-',
  'shared-utils-',
  'style-engine-',
  'zero-engine-',
];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (path.endsWith('.js')) out.push(path);
  }
  return out;
}

function readImports(file) {
  return [
    ...readFileSync(file, 'utf8').matchAll(
      /^(?:import|export)\s+(?:[^"']*?\s+from\s+)?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']/gm,
    ),
  ].map((match) => match[1] ?? match[2]);
}

function collectLocalGraph(entry) {
  const seen = new Set();

  function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);

    for (const specifier of readImports(file)) {
      if (specifier.startsWith('.')) visit(join(dirname(file), specifier));
    }
  }

  visit(join(distDir, entry));
  return [...seen];
}

function assertGraphExcludes(entry, forbiddenPrefixes) {
  const graph = collectLocalGraph(entry);
  const forbidden = graph.find((file) =>
    forbiddenPrefixes.some((prefix) => basename(file).startsWith(prefix)),
  );

  if (forbidden) {
    throw new Error(
      `${entry} unexpectedly loads ${basename(forbidden)}; keep its module graph isolated.`,
    );
  }
}

function assertGraphSizeAtMost(entry, maxBytes) {
  const bytes = collectLocalGraph(entry).reduce(
    (total, file) => total + statSync(file).size,
    0,
  );

  if (bytes > maxBytes) {
    throw new Error(
      `${entry} loads ${bytes} bytes of local JavaScript; expected at most ${maxBytes}.`,
    );
  }
}

function assertGraphOnlyLoads(entry, allowedPrefixes) {
  const graph = collectLocalGraph(entry);
  const unexpected = graph.find((file) => {
    if (file === join(distDir, entry)) return false;
    return !allowedPrefixes.some((prefix) => basename(file).startsWith(prefix));
  });

  if (unexpected) {
    throw new Error(
      `${entry} unexpectedly loads ${basename(unexpected)}; expected only ` +
        `${allowedPrefixes.join(', ')} chunks.`,
    );
  }
}

/** A browser bundle fails to build, or gets an empty stub, on a Node import. */
function assertGraphRunsInBrowser(entry) {
  for (const file of collectLocalGraph(entry)) {
    const builtin = readImports(file).find((specifier) => isBuiltin(specifier));

    if (builtin) {
      throw new Error(
        `${entry} reaches ${builtin} through ${basename(file)}; client code must not import Node modules.`,
      );
    }
  }
}

for (const entry of entries) {
  await import(new URL(`../dist/${entry}`, import.meta.url));
}

// Server Components import React's `react-server` build, which has no
// `createContext`, `useContext` or `useInsertionEffect`. A named import of any
// of them fails to link there, and bundlers do not catch that.
for (const entry of ['index.js', 'core/index.js', 'ssr/index.js']) {
  const url = new URL(`../dist/${entry}`, import.meta.url).href;
  execFileSync(
    process.execPath,
    [
      '--conditions',
      'react-server',
      '--input-type=module',
      '-e',
      `await import(${JSON.stringify(url)});`,
    ],
    { stdio: 'pipe' },
  );
}

// Source tests cannot catch NODE_ENV being folded to "development" while the
// package is built. Load the emitted runtime in fresh consumer processes.
for (const [mode, debug, expectedDevMode] of [
  ['production', false, false],
  ['test', false, false],
  ['development', false, true],
  ['production', true, true],
]) {
  const result = JSON.parse(
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
          const warnings = [];
          console.warn = (...args) => warnings.push(args.join(' '));
          if (${debug}) {
            globalThis.window = {
              localStorage: { getItem: () => 'true' },
            };
          }
          const { configure, getConfig, computeStyles } =
            await import(${JSON.stringify(new URL('../dist/core/index.js', import.meta.url).href)});
          configure({ recipes: { existing: { display: 'block' } } });
          computeStyles({ recipe: 'missing-recipe' });
          const recipeWarnings = [...warnings];
          warnings.length = 0;
          const { tastyStatic } =
            await import(${JSON.stringify(new URL('../dist/static/index.js', import.meta.url).href)});
          tastyStatic({ display: 'block' });
          console.log(JSON.stringify({
            devMode: getConfig().devMode,
            recipeWarnings,
            staticWarnings: warnings,
          }));
        `,
      ],
      { encoding: 'utf8', env: { ...process.env, NODE_ENV: mode } },
    ),
  );

  const context = `NODE_ENV=${mode}, TASTY_DEBUG=${debug}`;
  assert.equal(result.devMode, expectedDevMode, context);
  assert.equal(result.recipeWarnings.length, expectedDevMode ? 1 : 0, context);
  assert.equal(
    result.staticWarnings.length,
    mode === 'production' ? 0 : 1,
    context,
  );
  if (expectedDevMode) {
    assert.match(
      result.recipeWarnings[0],
      /Recipe "missing-recipe" not found/,
      context,
    );
  }
}

// The original runtime debug switch must also survive a consuming app's
// production bundling and minification, with or without a process shim.
const consumerBundle = await build({
  stdin: {
    contents: `
      import { configure, getConfig, computeStyles } from './dist/core/index.js';
      configure({ recipes: { existing: { display: 'block' } } });
      computeStyles({ recipe: 'missing-recipe' });
      globalThis.tastyConfig = getConfig();
    `,
    resolveDir: dirname(distDir),
  },
  bundle: true,
  platform: 'browser',
  format: 'iife',
  write: false,
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
});

for (const processShim of [false, true]) {
  for (const debug of [false, true]) {
    const warnings = [];
    const sandbox = {
      ...(processShim ? { process: { env: { NODE_ENV: 'production' } } } : {}),
      window: { localStorage: { getItem: () => (debug ? 'true' : null) } },
      console: { warn: (...args) => warnings.push(args.join(' ')) },
    };
    runInNewContext(consumerBundle.outputFiles[0].text, sandbox);
    const context = `Production browser, process shim=${processShim}, TASTY_DEBUG=${debug}`;
    assert.equal(sandbox.tastyConfig.devMode, debug, context);
    assert.equal(warnings.length, debug ? 1 : 0, context);
  }
}

assertGraphExcludes('static/index.js', [
  'debug-',
  'dsl-',
  'react-runtime-',
  'runtime-engine-',
  'runtime-state-',
  'style-engine-',
]);
assertGraphExcludes('zero/index.js', [
  'debug-',
  'react-runtime-',
  'runtime-engine-',
  'runtime-state-',
]);
assertGraphExcludes('zero/babel.js', [
  'debug-',
  'react-runtime-',
  'runtime-engine-',
  'runtime-state-',
]);
assertGraphExcludes('ssr/next-config.js', [
  'collector-',
  'debug-',
  'hydration-',
  'react-runtime-',
  'runtime-engine-',
  'runtime-state-',
  'zero-engine-',
]);
assertGraphExcludes('ssr/index.js', [
  'debug-',
  'react-runtime-',
  'runtime-engine-',
  'zero-engine-',
]);
assertGraphExcludes('ssr/astro.js', [
  'debug-',
  'hydration-',
  'react-runtime-',
  'runtime-engine-',
  'zero-engine-',
]);
assertGraphExcludes('core/index.js', ['react-runtime-']);
assertGraphSizeAtMost('index.js', 559_600);
assertGraphSizeAtMost('core/index.js', 522_650);
assertGraphSizeAtMost('ssr/index.js', 375_350);
assertGraphSizeAtMost('ssr/astro.js', 389_750);
// `client.js` is the public hydration entry: one line that re-exports the chunk.
assertGraphOnlyLoads('ssr/astro-client.js', ['client.js', 'hydration-']);
assertGraphOnlyLoads('ssr/client.js', ['hydration-']);

for (const entry of [
  'index.js',
  'core/index.js',
  'static/index.js',
  'static/inject.js',
  'ssr/client.js',
  'ssr/astro-client.js',
  // Not in `entries`, but Next.js bundles it for the browser.
  'ssr/next.js',
]) {
  assertGraphRunsInBrowser(entry);
}

const chunkFiles = readdirSync(join(distDir, 'chunks'));
for (const prefix of expectedChunks) {
  if (
    !chunkFiles.some((file) => file.startsWith(prefix) && file.endsWith('.js'))
  ) {
    throw new Error(`Missing semantic runtime chunk: ${prefix}*.js`);
  }
}

const emitted = walk(distDir);
if (emitted.length > 33) {
  throw new Error(
    `Runtime build emitted ${emitted.length} JavaScript files; expected at most 33.`,
  );
}

for (const file of emitted) {
  const source = readFileSync(file, 'utf8');
  if (source.includes('.d.ts')) {
    throw new Error(`Runtime file references a declaration artifact: ${file}`);
  }
  // `jiti` is an optional peer, resolved on demand for `configFile` only.
  if (/^(?:import|export)\b[^;]*?["']jiti["']/m.test(source)) {
    throw new Error(
      `Runtime file statically imports the optional jiti: ${file}`,
    );
  }
}

console.log(
  `Built entrypoint check passed — ${entries.length} entries loaded from ` +
    `${emitted.length} JavaScript files.`,
);

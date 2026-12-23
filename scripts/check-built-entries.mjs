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
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { basename, dirname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';

import { releaseGroup } from './release-group.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
/** The packages with a build; `tastyle` has only a command. */
const packages = releaseGroup.filter(({ manifest }) => manifest.exports);

/**
 * The file that an import of one of the packages loads, or the one with its
 * declarations when `condition` is `types`.
 */
function resolveEntry(
  specifier,
  importer = 'This check',
  condition = 'import',
) {
  const target = packages.find(
    ({ name }) => specifier === name || specifier.startsWith(`${name}/`),
  );
  const entry =
    target?.manifest.exports[`.${specifier.slice(target.name.length)}`];
  if (!entry?.[condition]) {
    throw new Error(
      `${importer} imports ${specifier}, which no package exports.`,
    );
  }
  return join(target.dir, entry[condition]);
}

/** Every import specifier with JavaScript behind it. */
const entries = packages.flatMap(({ name, dir, manifest }) =>
  Object.entries(manifest.exports)
    .filter(([, target]) => typeof target !== 'string')
    .map(([subpath, target]) => {
      for (const file of [target.import, target.types]) {
        if (!existsSync(join(dir, file))) {
          throw new Error(
            `${relative(root, join(dir, file))} is missing. Run \`pnpm build\` first.`,
          );
        }
      }
      return name + subpath.slice(1);
    }),
);

/**
 * The entries that run in Node only. Every other entry can end up in a browser
 * bundle, so it must reach no Node module.
 */
const nodeEntries = new Set([
  '@tastyle/core/ssr',
  '@tastyle/core/internal/async-storage',
  '@tastyle/react/ssr',
  '@tastyle/compiler/babel-plugin',
  '@tastyle/compiler/zero',
  '@tastyle/compiler/zero/next',
  '@tastyle/compiler/ssr/next-config',
  '@tastyle/astro',
  '@tastyle/astro/middleware',
  '@tastyle/astro/middleware-static',
  '@tastyle/astro/middleware-extract',
  '@tastyle/astro/middleware-extract-static',
]);

/** The files next to the entries, for code that two or more entries load. */
const expectedChunks = {
  '@tastyle/core': [
    'async-storage-',
    'collector-',
    'config-engine-',
    'css-definitions-',
    'css-resources-',
    'debug-',
    'dsl-',
    'hydration-',
    'runtime-engine-',
    'runtime-state-',
    'shared-utils-',
    'style-engine-',
  ],
  '@tastyle/react': ['context-'],
  '@tastyle/compiler': ['build-config-', 'config-file-', 'zero-engine-'],
};

function walk(dir, extension, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, extension, out);
    else if (path.endsWith(extension)) out.push(path);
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

/**
 * The files an entry loads, its own and those of the other packages. With
 * `types` as the condition, the declarations instead of the JavaScript.
 */
function collectGraph(entry, condition = 'import') {
  const seen = new Set();

  function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);

    for (const specifier of readImports(file)) {
      if (specifier.startsWith('.')) {
        const path = join(dirname(file), specifier);
        visit(condition === 'types' ? path.replace(/\.js$/, '.d.ts') : path);
      } else if (specifier.startsWith('@tastyle/')) {
        visit(resolveEntry(specifier, relative(root, file), condition));
      }
    }
  }

  visit(resolveEntry(entry, undefined, condition));
  return [...seen];
}

function assertGraphExcludes(entry, forbiddenPrefixes) {
  const forbidden = collectGraph(entry).find((file) =>
    forbiddenPrefixes.some((prefix) => basename(file).startsWith(prefix)),
  );

  if (forbidden) {
    throw new Error(
      `${entry} unexpectedly loads ${relative(root, forbidden)}; keep its module graph isolated.`,
    );
  }
}

function assertGraphSizeAtMost(entry, maxBytes) {
  const bytes = collectGraph(entry).reduce(
    (total, file) => total + statSync(file).size,
    0,
  );

  if (bytes > maxBytes) {
    throw new Error(
      `${entry} loads ${bytes} bytes of Tasty's JavaScript; expected at most ${maxBytes}.`,
    );
  }
}

function assertGraphOnlyLoads(entry, allowedPrefixes) {
  const unexpected = collectGraph(entry)
    .slice(1)
    .find(
      (file) =>
        !allowedPrefixes.some((prefix) => basename(file).startsWith(prefix)),
    );

  if (unexpected) {
    throw new Error(
      `${entry} unexpectedly loads ${relative(root, unexpected)}; expected only ` +
        `${allowedPrefixes.join(', ')} files.`,
    );
  }
}

/** A browser bundle fails to build, or gets an empty stub, on a Node import. */
function assertGraphRunsInBrowser(entry) {
  for (const file of collectGraph(entry)) {
    const builtin = readImports(file).find((specifier) => isBuiltin(specifier));

    if (builtin) {
      throw new Error(
        `${entry} reaches ${builtin} through ${relative(root, file)}; client code must not import Node modules. An entry for servers belongs in \`nodeEntries\`.`,
      );
    }
  }
}

/** Only `@tastyle/react` needs React's types: the rest works without them. */
function assertDeclarationsWithoutReact(entry) {
  for (const file of collectGraph(entry, 'types')) {
    if (readImports(file).some((specifier) => /^react\b/.test(specifier))) {
      throw new Error(
        `The declarations of ${entry} load React in ${relative(root, file)}.`,
      );
    }
  }
}

for (const entry of entries) {
  // It needs `next/navigation`, which only Next.js can load.
  if (entry === '@tastyle/react/ssr/next') continue;
  await import(pathToFileURL(resolveEntry(entry)));
}

for (const { name, dir } of packages) {
  // A package that carries a copy of another's code runs with a second config
  // and a second injector.
  for (const map of walk(join(dir, 'dist'), '.js.map')) {
    for (const source of JSON.parse(readFileSync(map, 'utf8')).sources) {
      if (!join(dirname(map), source).startsWith(join(dir, 'src') + sep)) {
        throw new Error(
          `${relative(root, map)} contains ${source}, which is not a file of ${name}.`,
        );
      }
    }
  }

  // Also in the declarations: a missing subpath there turns types into `any`.
  for (const extension of ['.js', '.d.ts']) {
    for (const file of walk(join(dir, 'dist'), extension)) {
      for (const specifier of readImports(file)) {
        if (specifier.startsWith('@tastyle/')) {
          resolveEntry(specifier, relative(root, file));
        }
      }
    }
  }
}

// Server Components import React's `react-server` build, which has no
// `createContext`, `useContext` or `useInsertionEffect`. A named import of any
// of them fails to link there, and bundlers do not catch that.
for (const entry of ['@tastyle/react', '@tastyle/core', '@tastyle/core/ssr']) {
  const url = pathToFileURL(resolveEntry(entry)).href;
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
            await import(${JSON.stringify(pathToFileURL(resolveEntry('@tastyle/core')).href)});
          configure({ recipes: { existing: { display: 'block' } } });
          computeStyles({ recipe: 'missing-recipe' });
          const recipeWarnings = [...warnings];
          warnings.length = 0;
          const { tastyStatic } =
            await import(${JSON.stringify(pathToFileURL(resolveEntry('@tastyle/compiler/static')).href)});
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
      import { configure, getConfig, computeStyles } from '@tastyle/core';
      configure({ recipes: { existing: { display: 'block' } } });
      computeStyles({ recipe: 'missing-recipe' });
      globalThis.tastyConfig = getConfig();
    `,
    // Core itself is not in the node_modules of the root.
    resolveDir: join(root, 'packages/react'),
  },
  bundle: true,
  // The root tsconfig maps the package names to their source.
  tsconfigRaw: {},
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

assertGraphExcludes('@tastyle/compiler/static', [
  'debug-',
  'dsl-',
  'runtime-engine-',
  'runtime-state-',
  'style-engine-',
]);
for (const entry of [
  '@tastyle/compiler/zero',
  '@tastyle/compiler/babel-plugin',
]) {
  assertGraphExcludes(entry, ['debug-', 'runtime-engine-', 'runtime-state-']);
}
assertGraphExcludes('@tastyle/compiler/ssr/next-config', [
  'collector-',
  'debug-',
  'hydration-',
  'runtime-engine-',
  'runtime-state-',
  'zero-engine-',
]);
assertGraphExcludes('@tastyle/core/ssr', ['debug-', 'runtime-engine-']);
assertGraphExcludes('@tastyle/astro', [
  'debug-',
  'hydration-',
  'runtime-engine-',
]);
assertGraphSizeAtMost('@tastyle/react', 559_600);
assertGraphSizeAtMost('@tastyle/core', 522_650);
assertGraphSizeAtMost('@tastyle/core/ssr', 375_350);
assertGraphSizeAtMost('@tastyle/astro', 389_750);
// `client.js` is one line that re-exports the chunk.
assertGraphOnlyLoads('@tastyle/core/ssr/client', ['hydration-']);
assertGraphOnlyLoads('@tastyle/react/ssr/client', ['client.js', 'hydration-']);
assertGraphOnlyLoads('@tastyle/astro/client', ['client.js', 'hydration-']);

for (const entry of entries) {
  if (!nodeEntries.has(entry)) assertGraphRunsInBrowser(entry);

  // React's components and hooks stay out of what other frameworks load.
  if (!entry.startsWith('@tastyle/react')) {
    assertDeclarationsWithoutReact(entry);
    const file = collectGraph(entry).find((path) =>
      path.startsWith(join(root, 'packages/react') + sep),
    );
    if (file) throw new Error(`${entry} loads ${relative(root, file)}.`);
  }
}

const emitted = packages.flatMap(({ dir }) => walk(join(dir, 'dist'), '.js'));
const entryFiles = new Set(entries.map((entry) => resolveEntry(entry)));
const chunks = {};
for (const file of emitted) {
  if (entryFiles.has(file)) continue;
  const { name } = packages.find(({ dir }) => file.startsWith(dir + sep));
  chunks[name] ??= [];
  chunks[name].push(basename(file).replace(/[\w-]{8}\.js$/, ''));
}
assert.deepEqual(chunks, expectedChunks);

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

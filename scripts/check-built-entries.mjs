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
import { createRequire, isBuiltin } from 'node:module';
import { basename, dirname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';

import { releaseGroup } from './workspace.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
/** The packages with a build; `tastyle` has only a command. */
const packages = releaseGroup().filter(({ manifest }) => manifest.exports);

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
  '@tastyle/compiler/zero/vite',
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
    'dsl-',
    'hydration-',
    'runtime-engine-',
    'runtime-state-',
    'shared-utils-',
    'style-engine-',
  ],
  '@tastyle/react': ['context-', 'nonce-style.js', 'styled-element.js'],
  '@tastyle/compiler': [
    'build-config-',
    'build-css-',
    'config-file-',
    'zero-engine-',
    'next-css.js',
  ],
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

/**
 * Only `@tastyle/react` needs React: an app without it can use the rest. A type
 * from React counts too, since it needs `@types/react`.
 */
function assertWithoutReact(entry) {
  for (const condition of ['import', 'types']) {
    for (const file of collectGraph(entry, condition)) {
      const specifier = readImports(file).find((name) =>
        /^(?:react(?:-dom)?|@tastyle\/react)(?:\/|$)/.test(name),
      );
      if (specifier) {
        throw new Error(
          `${entry} loads ${specifier} through ${relative(root, file)}.`,
        );
      }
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

// Next.js finds the client components of Server Components by this directive.
// The browser loads the files on their pages, where Tasty has no other code.
const reactDist = join(
  packages.find(({ name }) => name === '@tastyle/react').dir,
  'dist',
);
for (const [file, imports] of [
  ['styled-element.js', [/^react$/]],
  ['nonce-style.js', [/^\.\/chunks\/context-/, /^react$/]],
]) {
  const path = join(reactDist, file);
  assert.match(readFileSync(path, 'utf8'), /^["']use client["'];/);
  const found = readImports(path).sort();
  assert.equal(found.length, imports.length, `${file} imports ${found}`);
  imports.forEach((name, i) => assert.match(found[i], name));
}

// `withTastyZero()` gives Next.js the paths of these files.
const compilerDir = packages.find(
  ({ name }) => name === '@tastyle/compiler',
).dir;
assert(existsSync(join(compilerDir, 'tastyle-static.css')));
assert(require(join(compilerDir, 'tastyle-babel-hooks.cjs'))().config);
assert.match(
  await require(join(compilerDir, 'tastyle-static-loader.cjs')).call({
    resourceQuery: '',
    getOptions: () => ({}),
  }),
  /^@property/,
);

// Source tests cannot catch NODE_ENV being folded to "development" while the
// package is built. Load the emitted runtime in fresh consumer processes.
for (const [mode, debug, expectWarning] of [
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
          const { configure, computeStyles } =
            await import(${JSON.stringify(pathToFileURL(resolveEntry('@tastyle/core')).href)});
          configure({ recipes: { existing: { display: 'block' } } });
          computeStyles({ recipe: 'missing-recipe' });
          const recipeWarnings = [...warnings];
          warnings.length = 0;
          const { tastyStatic } =
            await import(${JSON.stringify(pathToFileURL(resolveEntry('@tastyle/compiler/static')).href)});
          tastyStatic({ display: 'block' });
          console.log(JSON.stringify({
            recipeWarnings,
            staticWarnings: warnings,
          }));
        `,
      ],
      { encoding: 'utf8', env: { ...process.env, NODE_ENV: mode } },
    ),
  );

  const context = `NODE_ENV=${mode}, TASTY_DEBUG=${debug}`;
  assert.equal(result.recipeWarnings.length, expectWarning ? 1 : 0, context);
  // `TASTY_DEBUG` can't show what a production bundle leaves out.
  assert.equal(
    result.staticWarnings.length,
    mode === 'development' ? 1 : 0,
    context,
  );
  if (expectWarning) {
    assert.match(
      result.recipeWarnings[0],
      /Recipe "missing-recipe" not found/,
      context,
    );
  }
}

/** An app that makes one mistake, bundled with this in place of NODE_ENV. */
async function bundleApp(nodeEnv) {
  const { outputFiles } = await build({
    stdin: {
      contents: `
        import { configure, computeStyles } from '@tastyle/react';
        configure({ recipes: { existing: { display: 'block' } } });
        computeStyles({ recipe: 'missing-recipe' });
      `,
      // The packages are not in the node_modules of the root.
      resolveDir: join(root, 'packages/compiler'),
    },
    bundle: true,
    // React comes from a `require` of the page: its own files need `process`.
    external: ['react'],
    // The root tsconfig maps the package names to their source.
    tsconfigRaw: {},
    platform: 'browser',
    format: 'iife',
    write: false,
    minify: true,
    define: { 'process.env.NODE_ENV': nodeEnv },
  });
  return outputFiles[0].text;
}

const productionApp = await bundleApp('"production"');
const developmentApp = await bundleApp('"development"');
// As a page without a bundler gets it.
const unbundledApp = await bundleApp('process.env.NODE_ENV');

const emptyStorage = { localStorage: { getItem: () => null } };
const debugStorage = { localStorage: { getItem: () => 'true' } };
// As in a sandboxed iframe.
const deniedStorage = {
  get localStorage() {
    throw new Error('Access is denied for this document.');
  },
};
const processShim = { env: { NODE_ENV: 'production' } };

for (const [name, app, globals, expectWarning] of [
  ['production', productionApp, { window: emptyStorage }, false],
  [
    'production, denied storage',
    productionApp,
    { window: deniedStorage },
    false,
  ],
  // The debug switch must survive production bundling and minification.
  ['production, TASTY_DEBUG', productionApp, { window: debugStorage }, true],
  [
    'production, process',
    productionApp,
    { window: emptyStorage, process: processShim },
    false,
  ],
  [
    'production, process, TASTY_DEBUG',
    productionApp,
    { window: debugStorage, process: processShim },
    true,
  ],
  // A dev server such as Vite's puts NODE_ENV in, and gives no `process`.
  ['development', developmentApp, { window: emptyStorage }, true],
  ['no bundler', unbundledApp, { window: emptyStorage }, false],
  ['no bundler, TASTY_DEBUG', unbundledApp, { window: debugStorage }, true],
]) {
  const warnings = [];
  const sandbox = {
    ...globals,
    require,
    console: { warn: (...args) => warnings.push(args.join(' ')) },
  };
  runInNewContext(app, sandbox);
  assert.equal(warnings.length, expectWarning ? 1 : 0, name);
}

// One text of `emitWarning()`, `warnOnceInDevBuild()` and `checkInDevBuild()`.
for (const text of [
  'Tasty ignores this key',
  'a state is missing at the end',
  'Browser rejected CSS',
  'a background is one color',
]) {
  assert(developmentApp.includes(text), `The bundle has no "${text}".`);
  assert(
    !productionApp.includes(text),
    `The production bundle contains the warning "${text}".`,
  );
}

assertGraphExcludes('@tastyle/compiler/static', [
  'dsl-',
  'runtime-engine-',
  'runtime-state-',
  'style-engine-',
]);
for (const entry of [
  '@tastyle/compiler/zero',
  '@tastyle/compiler/babel-plugin',
]) {
  assertGraphExcludes(entry, ['runtime-engine-', 'runtime-state-']);
}
assertGraphExcludes('@tastyle/compiler/ssr/next-config', [
  'collector-',
  'hydration-',
  'runtime-engine-',
  'runtime-state-',
  'zero-engine-',
]);
assertGraphExcludes('@tastyle/core/ssr', ['runtime-engine-']);
assertGraphExcludes('@tastyle/astro', ['hydration-', 'runtime-engine-']);
assertGraphSizeAtMost('@tastyle/react', 435_500);
assertGraphSizeAtMost('@tastyle/core', 412_000);
assertGraphSizeAtMost('@tastyle/core/ssr', 342_000);
assertGraphSizeAtMost('@tastyle/astro', 360_500);
// `client.js` is one line that re-exports the chunk.
assertGraphOnlyLoads('@tastyle/core/ssr/client', ['hydration-']);
assertGraphOnlyLoads('@tastyle/react/ssr/client', ['client.js', 'hydration-']);
assertGraphOnlyLoads('@tastyle/astro/client', ['client.js', 'hydration-']);

for (const entry of entries) {
  if (!nodeEntries.has(entry)) assertGraphRunsInBrowser(entry);
  if (!entry.startsWith('@tastyle/react')) assertWithoutReact(entry);
}

const emitted = packages.flatMap(({ dir }) => walk(join(dir, 'dist'), '.js'));
const entryFiles = new Set(entries.map((entry) => resolveEntry(entry)));
const chunks = {};
for (const file of emitted) {
  if (entryFiles.has(file)) continue;
  const { name } = packages.find(({ dir }) => file.startsWith(dir + sep));
  chunks[name] ??= [];
  chunks[name].push(basename(file).replace(/(?<=-)[\w-]{8}\.js$/, ''));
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

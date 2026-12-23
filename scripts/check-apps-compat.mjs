#!/usr/bin/env node
/**
 * Build and check small apps with the packed packages. pnpm installs them
 * without hoisting, so an import of a package that its importer does not list
 * fails here, as it does in Yarn PnP. Build first.
 *
 * The apps are in `apps-compat/`: `tools` (the command line, lint and Babel),
 * `next`, `astro` and `types`. The last two get their component from the linked
 * package `ui`, and don't list Tasty for React. `astro` also uses `kit`, which
 * is installed from a tarball, as from npm. `next` is also built with the oldest
 * Next.js and React that Tasty supports.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { packPackages } from './pack-packages.mjs';
import { publishedPackages } from './workspace.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const temp = realpathSync(mkdtempSync(join(tmpdir(), 'tasty-apps-compat-')));

/** Runs a command in an app and returns what it printed. */
function run(app, command, args, { status = 0 } = {}) {
  const result = spawnSync(command, args, {
    cwd: join(temp, app),
    encoding: 'utf8',
    env: {
      ...process.env,
      ASTRO_TELEMETRY_DISABLED: '1',
      NEXT_TELEMETRY_DISABLED: '1',
    },
  });
  const output = `${result.stdout}${result.stderr}`;
  if (result.status !== status) {
    throw new Error(
      `${command} ${args.join(' ')} in ${app} exited with ${result.status}, not ${status}:\n${output}`,
    );
  }
  return output;
}

const bin = (app, name, args, options) =>
  run(app, join(temp, app, 'node_modules/.bin', name), args, options);
const read = (path) => readFileSync(join(temp, path), 'utf8');
const write = (path, text) => writeFileSync(join(temp, path), text);

/** What the app `next-oldest` gets: the lower ends of the peer ranges. */
const oldest = {
  'next-oldest>next': '15.1.0',
  'next-oldest>react': '19.0.0',
  'next-oldest>react-dom': '19.0.0',
};

function install() {
  cpSync(new URL('./apps-compat/', import.meta.url), temp, { recursive: true });

  cpSync(join(temp, 'next'), join(temp, 'next-oldest'), { recursive: true });
  write(
    'next-oldest/package.json',
    JSON.stringify({
      ...JSON.parse(read('next/package.json')),
      name: 'next-oldest',
    }),
  );

  // The same Astro app, but it lists Tasty for React too. Vite then finds that
  // package from the app, and could load it apart from the others.
  const manifest = JSON.parse(read('astro/package.json'));
  manifest.dependencies['@tastyle/react'] = '*';
  for (const app of ['astro-react', 'astro-manual']) {
    cpSync(join(temp, 'astro'), join(temp, app), { recursive: true });
    write(`${app}/package.json`, JSON.stringify({ ...manifest, name: app }));
  }
  // This one registers the middleware itself, without the integration.
  write(
    'astro-manual/astro.config.mjs',
    `import react from '@astrojs/react';
     export default { integrations: [react()] };`,
  );
  write(
    'astro-manual/src/middleware.js',
    `import { tastyMiddleware } from '@tastyle/astro';
     export const onRequest = tastyMiddleware();`,
  );

  // The versions of this repository, so that most of them are in pnpm's store.
  const installed = createRequire(import.meta.url);
  const versions = Object.fromEntries(
    [
      '@astrojs/react',
      '@babel/core',
      '@babel/helper-plugin-utils',
      '@babel/types',
      '@types/react',
      'astro',
      'eslint',
      'next',
      'react',
      'react-dom',
    ].map((name) => {
      const manifest = join(root, 'node_modules', name, 'package.json');
      return [name, installed(manifest).version];
    }),
  );
  const tarballs = packPackages(temp, [
    ...publishedPackages(),
    { name: '@acme/kit', dir: join(temp, 'kit') },
  ]);
  write(
    'pnpm-workspace.yaml',
    // JSON is YAML.
    JSON.stringify({
      packages: ['*', '!kit'],
      hoist: false,
      overrides: { ...versions, ...oldest, ...fileSpecifiers(tarballs) },
      ...releaseAge(),
    }),
  );
  write('package.json', '{ "private": true }');
  run('.', 'pnpm', ['install', '--ignore-scripts', '--prefer-offline']);
}

/** This install has no lockfile, so it needs the repository's release age. */
function releaseAge() {
  const config = JSON.parse(
    execFileSync('pnpm', ['config', 'list', '--json'], {
      cwd: root,
      encoding: 'utf8',
    }),
  );
  return Object.fromEntries(
    Object.entries(config).filter(([key]) =>
      key.startsWith('minimumReleaseAge'),
    ),
  );
}

const fileSpecifiers = (tarballs) =>
  Object.fromEntries(
    Object.entries(tarballs).map(([name, path]) => [name, `file:${path}`]),
  );

function checkTools() {
  const tastyle = (...args) => bin('tools', 'tastyle', args);
  assert.match(tastyle('config'), /#brand/);
  assert.match(tastyle('config-sync'), /In sync/);
  assert.match(
    tastyle('styles', '{"fill":"#brand"}'),
    /background-color: var\(--brand-color\)/,
  );

  bin('tools', 'eslint', ['--max-warnings=0', 'src/valid.js']);
  assert.match(
    bin('tools', 'eslint', ['src/invalid.js'], { status: 1 }),
    /#missing.*tasty\/valid-color-token/,
  );

  const [css, code] = JSON.parse(
    run('tools', process.execPath, [
      '--input-type=module',
      '--eval',
      `import { transformFileSync } from '@babel/core';
       import { readFileSync } from 'node:fs';
       const { code } = transformFileSync('src/static.js', {
         configFile: false,
         plugins: [['@tastyle/compiler/babel-plugin', { output: 'out.css' }]],
       });
       console.log(JSON.stringify([readFileSync('out.css', 'utf8'), code]));`,
    ]),
  );
  assert.match(css, /padding: 16px/);
  assert.doesNotMatch(code, /tastyStatic\(/);
}

function checkNext(app) {
  bin(app, 'next', ['build']);
  const html = read(`${app}/.next/server/app/index.html`);
  assert.match(html, /padding: ?21px/, 'The CSS of the server component');
  assert.match(html, /padding: ?35px/, 'The CSS of the client component');
}

function checkAstroAndTypes() {
  const tsc = join(root, 'node_modules/typescript/bin/tsc6');
  run('ui', process.execPath, [tsc]);

  for (const app of ['astro', 'astro-react', 'astro-manual']) {
    bin(app, 'astro', ['build']);
    const html = read(`${app}/dist/index.html`);
    // `ui` configures the nonce and the unit, and `kit` the token. Another copy
    // of core on the server would miss what one of them configures.
    assert.match(html, /<style data-tastyle-ssr nonce="test-nonce">/, app);
    assert.match(html, /padding: 21px/, `${app}: the linked package`);
    assert.match(html, /padding: 35px/, `${app}: the installed package`);
    assert.match(html, /--kit-color: teal/, `${app}: the installed package`);
  }

  run('types', process.execPath, [tsc]);
}

try {
  for (const [what, check] of [
    ['Installing the packed packages', install],
    ['Checking the command line, lint and Babel', checkTools],
    ['Building the Next.js app', () => checkNext('next')],
    [
      `Building it with Next.js ${oldest['next-oldest>next']}`,
      () => checkNext('next-oldest'),
    ],
    ['Building the Astro apps and checking types', checkAstroAndTypes],
  ]) {
    const start = performance.now();
    check();
    console.log(
      `${what}: passed in ${((performance.now() - start) / 1000).toFixed(1)} s`,
    );
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}

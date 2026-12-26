#!/usr/bin/env node
/**
 * Build and check small apps with the packed packages. pnpm installs them
 * without hoisting, so an import of a package that its importer does not list
 * fails here, as it does in Yarn PnP. Build first.
 *
 * The apps are in `apps-compat/`: `tools` (the command line, lint and Babel),
 * `next`, `vite`, `astro` and `types`. The last two get their component from the linked
 * package `ui`, and don't list Tasty for React. `ui` also publishes the types
 * of the documented functions, and its build stops at a type that has no public
 * name. `astro` also uses `kit`, which is installed from a tarball, as from npm.
 * `next` is also built with the oldest Next.js and React that Tasty supports.
 * The oldest one uses webpack, and the other one Turbopack. `vite` has the
 * oldest Vite that the plugin supports. The tests of the plugin have a new one.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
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
const tsc = join(root, 'node_modules/typescript/bin/tsc6');
const temp = realpathSync(mkdtempSync(join(tmpdir(), 'tasty-apps-compat-')));

const env = {
  ...process.env,
  ASTRO_TELEMETRY_DISABLED: '1',
  NEXT_TELEMETRY_DISABLED: '1',
};

/** Runs a command in an app and returns what it printed. */
function run(app, command, args, { status = 0 } = {}) {
  const result = spawnSync(command, args, {
    cwd: join(temp, app),
    encoding: 'utf8',
    env,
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

/** How many modules with `tastyStatic()` a page of `next` imports. */
const staticModules = 12;

function install() {
  cpSync(new URL('./apps-compat/', import.meta.url), temp, { recursive: true });

  // Each one imports the next one. So the bundler has the CSS of the first
  // before it finds the last.
  for (let index = 0; index < staticModules; index++) {
    write(
      `next/app/static/part-${index}.js`,
      `import { tastyStatic } from '@tastyle/compiler/static';
       ${index + 1 < staticModules ? `import './part-${index + 1}';` : ''}
       tastyStatic('.part-${index}', { order: ${index} });`,
    );
  }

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
  // This one also has a configuration of its own, which nothing imports.
  write(
    'astro-react/astro.config.mjs',
    `import react from '@astrojs/react';
     import { tastyIntegration } from '@tastyle/astro';
     export default {
       integrations: [react(), tastyIntegration({ config: './src/tasty-config.js' })],
     };`,
  );
  write(
    'astro-react/src/tasty-config.js',
    `import { configure } from '@tastyle/react';
     configure({ tokens: { '#app': 'teal' } });`,
  );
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

async function checkNext(app) {
  bin(app, 'next', ['build']);
  const html = read(`${app}/.next/server/app/index.html`);
  const styles = stylesOf(html);
  assert.match(styles, /padding: ?21px/, 'The CSS of the server component');
  assert.match(styles, /padding: ?35px/, 'The CSS of the client component');
  // Next.js waits for the content, so the page never has the fallback.
  assert.match(styles, /padding: ?63px/, 'The CSS that a fallback had first');
  assert.match(
    html,
    /<button class="[^"]+">Open<\/button>/,
    'A client component gives children to a server component',
  );

  assert(loadsEngine(app, 'index'), 'A client component needs the engine');
  assert(
    !loadsEngine(app, 'server'),
    'A page of Server Components loads the style engine in the browser',
  );

  const links = read(`${app}/.next/server/app/static.html`).matchAll(
    /<link rel="stylesheet" href="\/_next\/([^"?]+)/g,
  );
  const css = Array.from(links, ([, path]) => read(`${app}/.next/${path}`));
  assert.deepEqual(
    css.join('').match(/--from-config:|\.part-\d+/g),
    [
      '--from-config:',
      ...Array.from(
        { length: staticModules },
        (_, index) => `.part-${index}`,
      ).reverse(),
    ],
    'The CSS of the configuration and of each module with `tastyStatic()`',
  );

  // Pages that render at the same time have only their own rules.
  const names = Array.from({ length: 12 }, (_, index) => `page-${index}`);
  const pages = await requestNext(app, names);
  assert.deepEqual(
    pages.map((html) => [...new Set(stylesOf(html).match(/page-\d+/g))]),
    names.map((name) => [name]),
    'The rules of the style functions of each page',
  );
}

/** The CSS in the `<style>` tags. The payload in the page has CSS too. */
const stylesOf = (html) =>
  Array.from(
    html.matchAll(/<style[^>]*>(.*?)<\/style>/gs),
    ([, css]) => css,
  ).join('\n');

/** Whether the scripts of a page have a name that is in the style engine. */
const loadsEngine = (app, page) =>
  Array.from(
    read(`${app}/.next/server/app/${page}.html`).matchAll(
      /<script src="\/_next\/([^"?]+)/g,
    ),
    ([, path]) => read(`${app}/.next/${decodeURIComponent(path)}`),
  ).some((code) => code.includes('__tastyle_cfg_tokens__'));

/** Starts a Next.js app and requests these paths at once. */
async function requestNext(app, paths) {
  const cli = join(temp, app, 'node_modules/next/dist/bin/next');
  const server = spawn(process.execPath, [cli, 'start', '--port', '0'], {
    cwd: join(temp, app),
    env,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    const origin = await new Promise((resolve, reject) => {
      let output = '';
      server.stdout.on('data', (chunk) => {
        output += chunk;
        const url = /http:\/\/localhost:\d+/.exec(output);
        if (url && output.includes('Ready')) resolve(url[0]);
      });
      server.on('exit', () => reject(new Error(`next start:\n${output}`)));
    });
    return await Promise.all(
      paths.map(async (path) => (await fetch(`${origin}/${path}`)).text()),
    );
  } finally {
    server.kill();
  }
}

function checkVite() {
  bin('vite', 'vite', ['build']);
  const [, path] = /href="\/(assets\/[^"]+\.css)"/.exec(
    read('vite/dist/index.html'),
  );
  assert.deepEqual(
    read(`vite/dist/${path}`).match(/--from-config:|\.first|\.base|100%/g),
    ['--from-config:', '.first', '.base', '100%'],
    'The CSS of the configuration and of each module, in the order of imports',
  );
  run('vite', process.execPath, [tsc]);
}

function checkAstroAndTypes() {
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
    if (app === 'astro-react') assert.match(html, /--app-color: teal/, app);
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
    ['Building the Vite app', checkVite],
    ['Building the Astro apps and checking types', checkAstroAndTypes],
  ]) {
    const start = performance.now();
    await check();
    console.log(
      `${what}: passed in ${((performance.now() - start) / 1000).toFixed(1)} s`,
    );
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}

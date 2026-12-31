import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { promisify } from 'node:util';

import { afterEach, describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);
const outputs: string[] = [];
const REPO_ROOT = resolve(__dirname, '../../..');
const ASTRO_BIN = resolve(REPO_ROOT, 'node_modules/astro/bin/astro.mjs');

afterEach(async () => {
  await Promise.all(
    outputs.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

/** Builds an app from `fixtures/` and returns the folder with the result. */
async function build(name: string): Promise<string> {
  const fixture = resolve(__dirname, 'fixtures', name);
  const output = await mkdtemp(joinTempPath());
  // The last two are caches.
  outputs.push(
    output,
    resolve(fixture, '.astro'),
    resolve(fixture, 'node_modules'),
  );

  await execFileAsync(process.execPath, [
    ASTRO_BIN,
    'build',
    '--root',
    fixture,
    '--outDir',
    output,
  ]);
  return output;
}

describe('Astro production extraction fixture', () => {
  it('extracts shared and page CSS and ships no client Tasty runtime', async () => {
    const output = await build('astro-extraction');

    const index = await readFile(resolve(output, 'index.html'), 'utf8');
    const about = await readFile(resolve(output, 'about/index.html'), 'utf8');
    const assets = await readdir(resolve(output, '_astro'));
    const sharedAsset = assets.find((name) =>
      /^tasty\.shared\.[a-f0-9]+\.css$/.test(name),
    );
    const pageFile = /tasty\.page\.[a-f0-9]+\.css/;
    const pageAsset = index.match(pageFile)?.[0];
    const aboutAsset = about.match(pageFile)?.[0];

    expect(sharedAsset).toBeDefined();
    expect(pageAsset).toBeDefined();
    expect(index).toContain(`href="/_astro/${sharedAsset}"`);
    expect(index).toContain(`href="/_astro/${pageAsset}"`);
    expect(about).toContain(`href="/_astro/${sharedAsset}"`);
    expect(aboutAsset).not.toBe(pageAsset);
    expect(index.indexOf(sharedAsset!)).toBeLessThan(index.indexOf(pageAsset!));
    expect(index.match(/tasty\.(?:shared|page)\.[a-f0-9]+\.css/g)).toHaveLength(
      2,
    );
    expect(about.match(/tasty\.(?:shared|page)\.[a-f0-9]+\.css/g)).toHaveLength(
      2,
    );
    expect(index).not.toContain('<style data-tastyle-ssr');
    expect(about).not.toContain('<style data-tastyle-ssr');
    expect(index).not.toContain('data-tastyle-extract');
    expect(about).not.toContain('data-tastyle-extract');
    expect(index).not.toContain('<script');
    expect(about).not.toContain('<script');

    const css = await readFile(resolve(output, '_astro', sharedAsset!), 'utf8');
    for (const expected of [
      '@property --extract-size',
      '@font-face',
      '@counter-style extract-counter',
      '@function --extract-double',
      '.extract-global',
      'display: block',
      '@keyframes extract-fade',
    ]) {
      expect(css).toContain(expected);
    }
    expect(css).not.toContain('page-only-fade');
    expect(css).toContain('.cascade-probe { color: blue;');
    const pageCSS = await readFile(
      resolve(output, '_astro', pageAsset!),
      'utf8',
    );
    expect(pageCSS).toContain('page-only-fade');
    expect(pageCSS).toContain('.cascade-probe { color: red;');
    // Raw CSS comes last, so it isn't in the shared file.
    const raw = '.extract-raw { --extract-raw: 1; }';
    expect(css).not.toContain(raw);
    expect(pageCSS.trimEnd().endsWith(raw)).toBe(true);
    expect(await readFile(resolve(output, '_astro', aboutAsset!), 'utf8')).toBe(
      raw,
    );
  }, 30_000);
});

describe('Astro production fixture with the option `setup`', () => {
  it('loads the module for each page, and in the browser only for islands', async () => {
    const output = await build('astro-setup');
    const page = await readFile(resolve(output, 'index.html'), 'utf8');
    const island = await readFile(resolve(output, 'island/index.html'), 'utf8');

    for (const html of [page, island]) {
      expect(html).toMatch(/:where\(\[data-from-config\]\) \{ margin: 35px;/);
      expect(html).toContain('padding: 21px');
      expect(html).toMatch(/quotes: ?['"]<['"]/);
    }

    // Only an island names a script, and it waits for this one.
    expect(page).not.toMatch(/<script[^>]+src=|<astro-island/);
    const url = island.match(/before-hydration-url="([^"]+)"/)![1];
    expect(await readModules(resolve(output, `.${url}`))).toContain(
      '[data-from-config]',
    );
    const component = island.match(/component-url="([^"]+)"/)![1];
    expect(
      await readFile(resolve(output, `.${component}`), 'utf8'),
    ).not.toContain('[data-from-config]');
  }, 30_000);
});

/** The code of a built module and of all that it imports. */
async function readModules(
  path: string,
  seen = new Set<string>(),
): Promise<string> {
  if (seen.has(path)) return '';
  seen.add(path);
  const code = await readFile(path, 'utf8');
  const imports = code.matchAll(/(?:from|import)\s*["'`](\.[^"'`]+)["'`]/g);
  const parts = Array.from(imports, ([, name]) =>
    readModules(resolve(path, '..', name), seen),
  );
  return [code, ...(await Promise.all(parts))].join('\n');
}

function joinTempPath(): string {
  return resolve(tmpdir(), 'tasty-astro-production-');
}

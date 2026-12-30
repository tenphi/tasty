import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { configure, resetConfig } from '@tastyle/core/src/config';
import { createServerStyleCollector } from '@tastyle/core/src/ssr/collector';
import { withTastyZero } from '../zero/next';
import { withTastyNext } from './next-config';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'tasty-next-shared-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  vi.unstubAllEnvs();
  resetConfig();
  await Promise.all(
    tempDirs.splice(0).map((path) => rm(path, { recursive: true })),
  );
});

describe('withTastyNext', () => {
  it('writes every eager configured CSS kind and preserves Next config', async () => {
    const outputDir = await makeTempDir();
    const existingWebpack = () => undefined;
    const existingHeaders = async () => [
      {
        source: '/existing',
        headers: [{ key: 'X-Existing', value: 'yes' }],
      },
    ];
    const wrapped = withTastyNext({
      outputDir,
      publicPath: '/assets/tasty',
      config: {
        tokens: {
          '$brand-gap': '12px',
          '$brand-track': '0.1em',
          '#brand': 'purple',
        },
        properties: {
          $rotation: {
            syntax: '<angle>',
            inherits: false,
            initialValue: '0deg',
          },
        },
        fontFaces: {
          Brand: {
            src: 'url("/fonts/brand.woff2") format("woff2")',
            fontDisplay: 'swap',
          },
        },
        counterStyles: {
          thumbs: { system: 'cyclic', symbols: '"👍"' },
        },
        functions: {
          $$double: { args: ['$value'], result: '($value * 2)' },
        },
        globalStyles: {
          body: { margin: '0', color: '#brand' },
        },
      },
    });

    const result = wrapped({
      basePath: '/docs',
      env: { EXISTING: 'yes' },
      headers: existingHeaders,
      webpack: existingWebpack,
    });
    const href = result.env?.TASTYLE_NEXT_SHARED_CSS_HREF;

    // Pin the full CSS byte stream: rule ordering and formatting feed the
    // content-addressed filename and must remain collector-compatible.
    expect(href).toBe('/docs/assets/tasty/tasty.shared.4cc544d63ea8.css');
    expect(result.env?.EXISTING).toBe('yes');
    expect(result.webpack).toBe(existingWebpack);
    expect(await result.headers!()).toEqual([
      {
        source: '/existing',
        headers: [{ key: 'X-Existing', value: 'yes' }],
      },
      {
        source: `/assets/tasty/${href!.split('/').at(-1)}`,
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ]);

    const files = await readdir(outputDir);
    expect(files).toEqual([href!.split('/').at(-1)]);
    const css = await readFile(join(outputDir, files[0]), 'utf8');
    expect(css).toContain('@property --rotation');
    expect(css).not.toContain('@property --clear-color');
    expect(css).toContain('--brand-gap: 12px');
    expect(css).toMatch(/^@layer tastyle \{ @property --brand-track .* \}$/m);
    expect(css).toMatch(/^@layer tastyle\.types \{ @property --brand-gap /m);
    expect(css).toContain('@font-face');
    expect(css).toContain('font-family: "Brand"');
    expect(css).toContain('@counter-style thumbs');
    expect(css).toContain('@function --double');
    expect(css).toContain('body');
    expect(css).toContain('margin: 0');

    // Build-time collection must not leave Tasty configured or locked in the
    // Next config process.
    expect(() => configure({ namePrefix: 'after-' })).not.toThrow();
  });

  it('includes plugin globals with direct configuration taking precedence', async () => {
    const outputDir = await makeTempDir();
    const result = withTastyNext({
      outputDir,
      publicPath: '/_tasty',
      config: {
        plugins: [
          {
            name: 'global-definitions',
            properties: {
              '$plugin-size': {
                syntax: '<length>',
                inherits: true,
                initialValue: '2px',
              },
            },
            tokens: { '$plugin-size': '3px' },
            fontFaces: {
              Plugin: { src: 'url("/fonts/plugin.woff2")' },
            },
            counterStyles: {
              plugin: { system: 'cyclic', symbols: '"P"' },
            },
            functions: {
              $$plugin: { args: ['$value'], result: '$value' },
            },
            globalStyles: {
              html: { padding: '$plugin-size' },
            },
          },
        ],
        tokens: { '$plugin-size': '5px' },
        globalStyles: {
          html: { color: 'red' },
        },
      },
    })({});
    const filename =
      result.env?.TASTYLE_NEXT_SHARED_CSS_HREF?.split('/').at(-1);
    const css = await readFile(join(outputDir, filename!), 'utf8');

    expect(css).toContain('@property --plugin-size');
    expect(css).toContain('--plugin-size: 5px');
    expect(css).toContain('font-family: "Plugin"');
    expect(css).toContain('@counter-style plugin');
    expect(css).toContain('@function --plugin');
    expect(css).toContain(
      'html { padding: var(--plugin-size); color: red; --current-color: red; }',
    );
  });

  it('emits the keyframes configured global styles animate, once', async () => {
    const outputDir = await makeTempDir();
    const result = withTastyNext({
      outputDir,
      publicPath: '/_tasty',
      config: {
        keyframes: { fade: { from: { opacity: 0 } } },
        globalStyles: {
          '.toast': { animation: 'fade 1s' },
          '.banner': { animation: 'fade 2s' },
        },
      },
    })({});
    const filename =
      result.env?.TASTYLE_NEXT_SHARED_CSS_HREF?.split('/').at(-1);
    const css = await readFile(join(outputDir, filename!), 'utf8');
    const names = [...css.matchAll(/@keyframes (\S+)/g)].map((m) => m[1]);

    expect(names).toEqual([expect.stringMatching(/^fade-\w+$/)]);
    expect(css).toContain(`.toast { animation: ${names[0]} 1s; }`);
    expect(css).toContain(`.banner { animation: ${names[0]} 2s; }`);
  });

  it('writes what the collector writes for the configuration', async () => {
    const outputDir = await makeTempDir();
    const mark = (symbols: string) => ({ system: 'cyclic', symbols });
    const angle = (initialValue: string) => ({
      syntax: '<angle>',
      inherits: false,
      initialValue,
    });
    const config = {
      properties: { $rot: angle('45deg') },
      tokens: { $lean: '10deg', '#brand': 'purple', $size: '2px' },
      keyframes: { spin: { to: { $turn: '1turn' } } },
      counterStyles: { mark: mark('"."') },
      functions: { $$double: { args: ['$value'], result: '($value * 2)' } },
      fontFaces: { Brand: { src: 'url(/brand.woff2)' } },
      globalStyles: {
        '.page': {
          '@property': { $rot: angle('10deg'), $lean: angle('10deg') },
          '@font-face': {
            Brand: { src: 'url(/brand.woff2)' },
            Text: { src: 'url(/text.woff2)' },
          },
          '@counter-style': { mark: mark('"-"'), dash: mark('"-"') },
          '@function': { $$half: { args: ['$value'], result: '$value / 2' } },
          animation: 'spin 1s',
          $size: '30deg',
        },
      },
    };
    const result = withTastyNext({
      outputDir,
      publicPath: '/_tasty',
      config,
    })({});
    const filename =
      result.env?.TASTYLE_NEXT_SHARED_CSS_HREF?.split('/').at(-1);
    const css = await readFile(join(outputDir, filename!), 'utf8');

    configure(config);
    const collector = createServerStyleCollector();
    collector.collectInternals();

    expect(css.split('\n').sort()).toEqual(
      collector.getCSS().split('\n').sort(),
    );
    expect(css).toMatch(/@property --turn [^}]*<angle>/);
  });

  it('loads a TypeScript config file', async () => {
    const root = await makeTempDir();
    const outputDir = 'public/generated/tasty';
    const configFile = join(root, 'tasty.config.ts');
    await writeFile(
      configFile,
      `export default { tokens: { '$from-file': '9px' } };`,
    );

    const result = withTastyNext({
      rootDir: root,
      configFile: './tasty.config.ts',
      outputDir,
    })({});
    const href = result.env?.TASTYLE_NEXT_SHARED_CSS_HREF;

    expect(href).toMatch(
      /^\/generated\/tasty\/tasty\.shared\.[a-f\d]{12}\.css$/,
    );
    const filename = href!.split('/').at(-1)!;
    expect(await readFile(join(root, outputDir, filename), 'utf8')).toContain(
      '--from-file: 9px',
    );
  });

  it('rejects an output directory outside public without publicPath', async () => {
    const outputDir = await makeTempDir();

    expect(() => withTastyNext({ config: {}, outputDir })({})).toThrow(
      '`publicPath` is required',
    );
  });

  it.each(['images/icon.svg', '../fonts/brand.woff2', '#document-filter'])(
    'rejects page-relative CSS URL %s',
    async (url) => {
      const outputDir = await makeTempDir();

      expect(() =>
        withTastyNext({
          outputDir,
          publicPath: '/_tasty',
          config: {
            fontFaces: { Brand: { src: `url("${url}")` } },
          },
        })({}),
      ).toThrow(`page-relative CSS URL "${url}"`);
    },
  );

  it('preserves older hashes for rolling deployments', async () => {
    const outputDir = await makeTempDir();
    await writeFile(join(outputDir, 'tasty.shared.000000000000.css'), 'stale');
    await writeFile(join(outputDir, 'keep.css'), 'keep');

    withTastyNext({
      outputDir,
      publicPath: '/_tasty',
      config: { tokens: { $version: '1px' } },
    })({});

    const files = (await readdir(outputDir)).sort();
    expect(files).toHaveLength(3);
    expect(files).toContain('keep.css');
    expect(files).toContain('tasty.shared.000000000000.css');
    expect(
      files.some((name) => /^tasty\.shared\.[a-f\d]{12}\.css$/.test(name)),
    ).toBe(true);
  });

  // Next.js would get an object without the config.
  it.each<[string, unknown]>([
    ['a function', () => ({ basePath: '/docs' })],
    ['a promise', Promise.resolve({ basePath: '/docs' })],
  ])('refuses %s, also in development', (_, nextConfig) => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(() => withTastyNext({ config: {} })(nextConfig as object)).toThrow(
      '(phase) => withTastyNext(options)(getConfig(phase))',
    );
    expect(() => withTastyZero()(nextConfig as object)).toThrow(
      '(phase) => withTastyZero(options)(getConfig(phase))',
    );
  });

  it('returns the original config unchanged when disabled', () => {
    const nextConfig = { env: { EXISTING: 'yes' } };

    expect(withTastyNext({ enabled: false })(nextConfig)).toBe(nextConfig);
  });

  it('writes no file in development, where an edit would not change it', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const outputDir = await makeTempDir();
    const nextConfig = {};
    const wrapped = withTastyNext({
      outputDir,
      publicPath: '/assets/tasty',
      config: { tokens: { $gap: '8px' } },
    });

    expect(wrapped(nextConfig)).toBe(nextConfig);
    expect(await readdir(outputDir)).toEqual([]);
  });

  it('does not add an unsupported headers hook to static exports', async () => {
    const outputDir = await makeTempDir();
    const result = withTastyNext({
      outputDir,
      publicPath: '/_tasty',
      config: {},
    })({ basePath: '', output: 'export' });

    expect(result.env?.TASTYLE_NEXT_SHARED_CSS_HREF).toMatch(
      /^\/_tasty\/tasty\.shared\.[a-f\d]{12}\.css$/,
    );
    expect(result.headers).toBeUndefined();
  });

  it('normalizes long trailing-slash suffixes in linear time', async () => {
    const outputDir = await makeTempDir();
    const result = withTastyNext({
      outputDir,
      publicPath: `/assets${'/'.repeat(100_000)}`,
      config: {},
    })({});

    expect(result.env?.TASTYLE_NEXT_SHARED_CSS_HREF).toMatch(
      /^\/assets\/tasty\.shared\.[a-f\d]{12}\.css$/,
    );
  });
});

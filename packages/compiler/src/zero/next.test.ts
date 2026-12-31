import * as fs from 'fs';
import { createRequire } from 'module';
import * as os from 'os';
import * as path from 'path';
import { fileURLToPath } from 'url';

import { loadPartialConfigSync, transformSync } from '@babel/core';

import { resetConfig } from '@tastyle/core/src/config';

import babelPlugin from './babel';
import { withTastyZero } from './next';
import type { TastyZeroNextOptions } from './next';
import { loadCSS } from './next-css';
import { clearWriterCache } from './writer-cache';

const packageDir = fileURLToPath(new URL('../..', import.meta.url));
const cssFile = path.join(packageDir, 'tastyle-static.css');
const cssLoader = path.join(packageDir, 'tastyle-static-loader.cjs');

/** The folder of the app. */
let appDir: string;

beforeEach(() => {
  appDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tasty-next-test-'));
  // The wrapper only looks for its path.
  const babelLoader = path.join(appDir, 'node_modules/babel-loader');
  fs.mkdirSync(babelLoader, { recursive: true });
  fs.writeFileSync(path.join(babelLoader, 'index.js'), '');
});

afterEach(() => {
  clearWriterCache();
  resetConfig();
  fs.rmSync(appDir, { recursive: true, force: true });
});

/** What each bundler gets: the options of the plugin and of the CSS loader. */
function bundlerOptions(options: TastyZeroNextOptions) {
  const config = withTastyZero(options)() as any;
  // Another wrapper can have a rule with the same loader.
  const svg = {
    test: /\.svg$/,
    use: [{ loader: 'babel-loader', options: {} }],
  };
  const webpack = { module: { rules: [svg] as any[] } };
  config.webpack(webpack, { dir: appDir });
  const [, code, css] = webpack.module.rules;
  expect(code.test.test('app/page.tsx')).toBe(true);

  const turbopack =
    config.turbopack.rules['*.{tsx,ts,jsx,js}'].loaders[0].options;
  return {
    turbopack: {
      babel: turbopack,
      plugin: turbopack.plugins[0],
      css: config.turbopack.rules['tastyle-static.css'].loaders[0],
      only: 'tastyle-static.css',
    },
    webpack: {
      babel: code.use[0].options,
      plugin: code.use[0].options.plugins[0],
      css: css.use[0],
      only: css.test,
    },
  };
}

/** Compiles a module of an app, in a process that knows no other module. */
function compile(file: string, code: string, options: object): string {
  clearWriterCache();
  return transformSync(code, {
    filename: path.join(appDir, file),
    plugins: [[babelPlugin, options]],
    babelrc: false,
    configFile: false,
  })!.code!;
}

/** The CSS of a page: its CSS imports in order, each file once. */
function pageCSS(modules: string[], options: object) {
  const requests = modules.flatMap((code) =>
    Array.from(
      code.matchAll(/import "([^"?]*tastyle-static\.css)(\?[^"]*)?";/g),
      ([, file, query = '']) => {
        expect(path.join(appDir, file)).toBe(cssFile);
        return query;
      },
    ),
  );
  const dependencies: string[] = [];
  const css = [...new Set(requests)].map((resourceQuery) =>
    loadCSS({
      resourceQuery,
      getOptions: () => options,
      addDependency: (file) => dependencies.push(file),
      cacheable: vi.fn(),
    }),
  );
  return { css, dependencies };
}

const part = (name: string, margin: string) => `
import { tastyStatic } from '@tastyle/compiler/static';
tastyStatic('.${name}', { margin: '${margin}', color: '#brand' });
`;

describe.each(['turbopack', 'webpack'] as const)(
  'withTastyZero with %s',
  (bundler) => {
    it('gives a page the CSS of its modules, whatever process compiled them', () => {
      const files = () => [process.cwd(), appDir].map((d) => fs.readdirSync(d));
      const filesBefore = files();
      const config = {
        tokens: { '#brand': 'rgb(1 2 3)' },
        globalStyles: { body: { margin: '0' } },
      };
      const { plugin, css, only } = bundlerOptions({ config })[bundler];
      expect(plugin[0]).toBe(path.join(import.meta.dirname, 'babel.js'));
      expect(css.loader).toBe(cssLoader);
      expect(fs.existsSync(cssLoader)).toBe(true);
      expect(cssFile.endsWith(only)).toBe(true);

      const second = compile('b.js', part('b', '2px'), plugin[1]);
      const first = compile('a.js', part('a', '1px'), plugin[1]);
      const page = pageCSS([first, second], css.options);

      expect(page.css).toHaveLength(3);
      expect(page.css[0]).toContain('@property --gap');
      expect(page.css[0]).toContain('--brand-color: rgb(1 2 3)');
      expect(page.css[0]).toMatch(/body\s*\{\s*margin: 0/);
      expect(page.css[1]).toMatch(/^\.a\s*\{[^}]*margin: 1px[^}]*\}\s*$/);
      expect(page.css[2]).toMatch(/^\.b\s*\{[^}]*margin: 2px[^}]*\}\s*$/);
      expect(files()).toEqual(filesBefore);
    });

    it.each(['theme.ts', 'theme.cjs', 'theme.json'])(
      'reads the config again when %s changes',
      (theme) => {
        const configFile = path.join(appDir, 'config.ts');
        fs.writeFileSync(
          configFile,
          `import tokens from './${theme}'; export default { tokens };`,
        );
        const themeFile = path.join(appDir, theme);
        const write = (color: string, time: number) => {
          const start = { '.ts': 'export default', '.cjs': 'module.exports =' };
          fs.writeFileSync(
            themeFile,
            `${start[path.extname(theme) as '.ts'] ?? ''} { "#brand": "${color}" }`,
          );
          fs.utimesSync(themeFile, time, time);
        };
        write('red', 1000);
        const { plugin, css } = bundlerOptions({
          configFile,
          configDeps: [themeFile],
        })[bundler];
        const page = () =>
          pageCSS([compile('a.js', part('a', '1px'), plugin[1])], css.options);
        const { css: before, dependencies } = page();
        expect(before[0]).toContain('--brand-color: red');
        expect(new Set(dependencies)).toEqual(new Set([configFile, themeFile]));

        write('blue', 2000);
        expect(page().css[0]).toContain('--brand-color: blue');
      },
    );

    // Both keep a result until a file changes that they know of. Turbopack also
    // keeps an error.
    it('names the files that decide what a module compiles to', () => {
      const write = (file: string, code: string) => {
        fs.writeFileSync(path.join(appDir, file), code);
        return path.join(appDir, file);
      };
      const configFile = write('config.ts', 'export default {};');
      const options = { configFile, configDeps: [path.join(appDir, 'theme')] };
      const { babel, plugin } = bundlerOptions(options)[bundler];
      const code = `
        import { tastyStatic } from '@tastyle/compiler/static';
        import { base } from './base';
        tastyStatic(base, { color: 'red' });
      `;
      // What `babel-loader` does with the hooks.
      const hooks = createRequire(import.meta.url)(babel.customize)();
      const load = () => {
        const addDependency = vi.fn();
        const config = loadPartialConfigSync({
          filename: path.join(appDir, 'a.js'),
          plugins: [[babelPlugin, plugin[1]]],
          babelrc: false,
          configFile: false,
        });
        const babelOptions = hooks.config.call({ addDependency }, config);
        let error;
        try {
          transformSync(code, babelOptions);
        } catch (e) {
          error = e;
        }
        return { error, files: addDependency.mock.calls.flat() };
      };

      const base = write(
        'base.js',
        part('x', '1px') + 'export const base = 1;',
      );
      const files = [configFile, options.configDeps[0], base];
      expect(load()).toEqual({ error: expect.any(Error), files });

      write(
        'base.js',
        `import { tastyStatic } from '@tastyle/compiler/static';
         export const base = tastyStatic({ margin: '1px' });`,
      );
      expect(load()).toEqual({ error: undefined, files });

      write('config.ts', 'throw new Error();');
      expect(load()).toEqual({
        error: expect.any(Error),
        files: files.slice(0, 2),
      });
    });

    it('puts the CSS of a module after its imports', () => {
      const { plugin } = bundlerOptions({})[bundler];
      const imports = Array.from(
        compile(
          'a.js',
          `'use client';
           import './before.css';
           /* kept */
           import { tastyStatic } from '@tastyle/compiler/static';
           import './after.css';
           export const card = tastyStatic({ padding: '1px' });`,
          plugin[1],
        ).matchAll(/'use client'|\/\* kept \*\/|import ['"]([^'"?]+)/g),
        ([all, file]) => (file ? path.basename(file) : all),
      );
      expect(imports).toEqual([
        "'use client'",
        'before.css',
        '/* kept */',
        'tastyle-static.css',
        'after.css',
        'tastyle-static.css',
      ]);
    });

    it('imports the CSS of the configuration alone without a call', () => {
      const { plugin, css } = bundlerOptions({
        config: {
          fontFaces: { Brand: { src: 'url(/brand.woff2)' } },
          functions: { $$double: { args: ['$v'], result: '($v * 2)' } },
          globalStyles: { h1: { font: 'Brand', textIndent: '$$double(1px)' } },
        },
      })[bundler];
      const page = pageCSS(
        [compile('a.js', `import '@tastyle/compiler/static';`, plugin[1])],
        css.options,
      );
      expect(page.css).toHaveLength(1);
      expect(page.css[0]).toContain('@property --gap');
      expect(page.css[0]).toContain('@font-face');
      expect(page.css[0]).toContain('@function --double');
      expect(compile('b.js', 'export const b = 1;', plugin[1])).not.toContain(
        'import',
      );
    });

    it('imports no CSS in inject mode', () => {
      const { plugin } = bundlerOptions({ mode: 'inject' })[bundler];
      const code = compile('a.js', part('a', '1px'), plugin[1]);
      expect(code).not.toContain('.css');
      expect(code).toContain('margin: 1px');
    });
  },
);

describe('withTastyZero in the dev server of webpack', () => {
  it('gives the CSS of the configuration new content in each build', () => {
    const cacheable = vi.fn();
    const load = (resourceQuery: string, hot: boolean) =>
      loadCSS({
        resourceQuery,
        hot,
        getOptions: () => ({}),
        addDependency: vi.fn(),
        cacheable,
      });
    const now = vi.spyOn(Date, 'now');
    const css = load('', false);
    expect(cacheable).not.toHaveBeenCalled();

    expect(load('', true).startsWith(css)).toBe(true);
    expect(cacheable).toHaveBeenCalledExactlyOnceWith(false);
    now.mockReturnValueOnce(1).mockReturnValueOnce(2);
    expect(load('', true)).not.toBe(load('', true));
  });

  it('gives the CSS of the configuration a file of its own', () => {
    const webpack = (isServer: boolean) => {
      const config = { module: { rules: [] }, optimization: {} as any };
      const context = { dir: appDir, dev: true, isServer, buildId: '' };
      withTastyZero()().webpack!(config, context);
      return config.optimization.splitChunks?.cacheGroups.tastyleStatic;
    };
    expect(webpack(true)).toBeUndefined();

    // The modules of the plugin of Next.js that extracts the CSS.
    const isInFile = (request: string, type = 'css/mini-extract') =>
      webpack(false).test({
        type,
        identifier: () => `css|css-loader.js!${request}|0`,
      });
    expect(isInFile(cssFile)).toBe(true);
    expect(isInFile(`${cssFile}?LmEge30`)).toBe(false);
    expect(isInFile(path.join(appDir, 'app.css'))).toBe(false);
    expect(isInFile(cssFile, 'javascript/auto')).toBe(false);
  });
});

// Turbopack keeps a result, or an error, also after a restart and between builds.
it('tells Turbopack when a package that compiles the styles is new', () => {
  vi.spyOn(process, 'cwd').mockReturnValue(appDir);
  const getOptions = () => {
    const { rules } = (withTastyZero()() as any).turbopack;
    const { loaders } = rules['*.{tsx,ts,jsx,js}'];
    const [, plugin] = loaders[0].options.plugins[0];
    const css = rules['tastyle-static.css'].loaders[0].options;
    expect(css.toolVersions).toBe(plugin.toolVersions);
    return plugin.toolVersions;
  };
  const { version } = JSON.parse(
    fs.readFileSync(path.join(packageDir, 'package.json'), 'utf8'),
  );
  const babelLoader = path.join(appDir, 'node_modules/babel-loader');

  const before = getOptions();
  fs.writeFileSync(
    path.join(babelLoader, 'package.json'),
    JSON.stringify({ version: '10.1.1' }),
  );
  const after = getOptions();
  vi.restoreAllMocks();

  expect(before).toContain(`${version},`);
  expect(before).toContain(',none,');
  expect(after).toBe(before.replace('none', '10.1.1'));
});

it.each(['turbopack', 'webpack'] as const)(
  'reads the syntax of TypeScript with %s',
  (bundler) => {
    const { babel, plugin } = bundlerOptions({})[bundler];
    const read = (file: string, code: string) =>
      transformSync(code, {
        parserOpts: babel.parserOpts,
        plugins: [[babelPlugin, plugin[1]]],
        babelrc: false,
        configFile: false,
        filename: path.join(appDir, file),
      })!.code;

    // Neither is JSX in a `.ts` file.
    const generic = 'const id = <T>(value: T) => <string>value;';
    expect(read('app/id.ts', generic)).toMatch(/=> <string> ?value;/);
    const element = 'const a = <b>{1 as number}</b>;';
    expect(read('app/page.tsx', element)).toBe(element);
    const accessor = 'class A {\n  @field accessor b = 1;\n}';
    expect(read('app/a.ts', accessor)).toContain('accessor b = 1');
  },
);

describe('withTastyZero with each version of Next.js', () => {
  const configFor = (version: string) => {
    const next = path.join(appDir, 'node_modules/next');
    fs.mkdirSync(next, { recursive: true });
    fs.writeFileSync(
      path.join(next, 'package.json'),
      JSON.stringify({ version }),
    );
    vi.spyOn(process, 'cwd').mockReturnValue(appDir);
    const { experimental, turbopack } = withTastyZero()();
    return { experimental, rule: turbopack?.rules?.['*.{tsx,ts,jsx,js}'] };
  };
  const load = (loader: string) => [expect.objectContaining({ loader })];

  afterEach(() => vi.restoreAllMocks());

  it('keeps the Turbopack rule of the app for the same files', () => {
    const rules = { '*.{ts,tsx,js,jsx}': { loaders: ['own-loader'] } };
    const config = withTastyZero()({ turbopack: { rules } });
    expect(config.turbopack.rules).toMatchObject(rules);
  });

  it('keeps the other options of the app', () => {
    configFor('16.0.0');
    const options = {
      experimental: { ppr: true },
      turbopack: { root: '/app' },
    };
    expect(withTastyZero()(options)).toMatchObject(options);
  });

  // Each version ignores the rule of the other one, and then Babel compiles
  // all packages.
  it('keeps Babel away from packages in Turbopack 16', () => {
    expect(configFor('16.0.0-canary.1')).toEqual({
      experimental: { turbopackUseBuiltinBabel: true },
      rule: { condition: { not: 'foreign' }, loaders: load('babel-loader') },
    });
  });

  it('keeps Babel away from packages in Turbopack 15', () => {
    const loader = path.join(appDir, 'node_modules/babel-loader/index.js');
    expect(configFor('15.3.0')).toEqual({
      rule: {
        foreign: false,
        default: { loaders: load(fs.realpathSync(loader)) },
      },
    });
  });

  it('sets no option that Next.js would warn about', () => {
    expect(configFor('15.2.9')).toEqual({});
  });
});

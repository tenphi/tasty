import * as fs from 'fs';
import { SourceMap } from 'module';
import * as os from 'os';
import * as path from 'path';

import { build, createServer } from 'vite';
import type { InlineConfig, Rolldown, Rollup, ViteDevServer } from 'vite';
import { startVitest } from 'vitest/node';

import { renderStyles } from '@tastyle/core';
import { configure, resetConfig } from '@tastyle/core/src/config';

import { tastyVite } from './vite';
import type { TastyViteOptions } from './vite';
import { clearWriterCache } from './writer-cache';

const IMPORT = "import { tastyStatic } from '@tastyle/compiler/static';\n";

/** `main.ts` imports the files in an order that is not that of their names. */
const APP = {
  'index.html': '<script type="module" src="/main.ts"></script>',
  'theme.ts': "export const brand = 'rgb(1 2 3)';",
  'tasty.config.ts': `import { brand } from './theme';
export default { tokens: { '#brand': brand } };`,
  'main.ts': `import './second';
import { wide } from './wide';
import { Card } from './card';
console.log(wide.className, Card);
import('./lazy');
import.meta.hot?.accept();`,
  'second.ts': `${IMPORT}tastyStatic('.order', { margin: '2px' });
export const zIndex = <number>2;`,
  'base.ts': `${IMPORT}export const base = tastyStatic({ padding: '1px' });
tastyStatic('.order', { margin: '1px' });`,
  'wide.ts': `${IMPORT}import { base } from './base';
export const wide = tastyStatic(base, { width: '100%' });`,
  // Without React, which this folder does not have.
  'card.tsx': `/** @jsxRuntime classic @jsx h */
${IMPORT}const h = (...args: unknown[]) => args;
interface Props { title: string }
export class Store { accessor count = 0 }
const card = tastyStatic({ fill: '#brand' } as const);
export const Card = ({ title }: Props) => <p className={card.className}>{title}</p>;`,
  'lazy.js': `${IMPORT}tastyStatic('.lazy', { margin: '3px' });`,
};

let appDir: string;
let server: ViteDevServer | undefined;

function writeFiles(files: Record<string, string>): void {
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(appDir, name), content);
  }
}

beforeEach(() => {
  appDir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'tasty-vite-test-')),
  );
  writeFiles(APP);
});

afterEach(async () => {
  await server?.close();
  server = undefined;
  clearWriterCache();
  resetConfig();
  fs.rmSync(appDir, { recursive: true, force: true });
});

const viteConfig = (options: TastyViteOptions = {}): InlineConfig => ({
  root: appDir,
  configFile: false,
  logLevel: 'silent',
  plugins: [tastyVite({ configFile: 'tasty.config.ts', ...options })],
});

/** Builds the app; returns the files by name, without the hash. */
async function buildApp(config: InlineConfig['build'] = {}) {
  const { output } = (await build({
    ...viteConfig(),
    build: {
      write: false,
      minify: false,
      ...config,
    },
  })) as Rollup.RollupOutput;

  return Object.fromEntries(
    output.map((file) => [
      file.fileName.replace(/^assets\/|-[\w-]{8}(?=\.)/g, ''),
      String(file.type === 'chunk' ? file.code : file.source),
    ]),
  );
}

/** The parts of the CSS that tell the files apart, in order. */
const marks = (css: string) =>
  css.match(
    /--brand-color: ?[^;]+|(?<![-\w])(?:margin|padding|width): ?[^;]+/g,
  );

describe('tastyVite in a build', () => {
  it('has the rules of all files, in the order of the imports', async () => {
    const files = await buildApp();

    expect(marks(files['index.css'])).toEqual([
      '--brand-color: rgb(1 2 3)',
      'margin: 2px',
      'padding: 1px',
      'margin: 1px',
      'padding: 1px',
      'width: 100%',
    ]);
    expect(files['index.css']).toMatch(/background-color: var\(--brand-color/);
    expect(marks(files['lazy.css'])).toEqual(['margin: 3px']);
    expect(files['index.js'] + files['lazy.js']).not.toMatch(
      /tastyStatic|tastyle-static/,
    );
    expect(fs.readdirSync(appDir).sort()).toEqual(Object.keys(APP).sort());
  });

  // Astro turns it into JavaScript first.
  it('compiles an `.astro` file', async () => {
    writeFiles({
      'page.astro': APP['lazy.js'],
      'main.ts': "import './page.astro';",
    });
    const files = await buildApp();

    expect(marks(files['index.css'])).toContain('margin: 3px');
  });

  // Rollup, in Vite 6 and 7, needs this for a base that is in the build too.
  // `wide.ts` uses only the class of `base.ts`, which is in its own CSS then.
  it('keeps a base in a package without side effects', async () => {
    writeFiles({ 'package.json': '{ "sideEffects": false }' });
    const files = await buildApp();

    expect(files['index.css']).toMatch(/\.order\s*{\s*margin: ?1px/);
  });

  it('watches the file of a base that is not in the build', async () => {
    const watcher = (await build({
      ...viteConfig(),
      build: {
        watch: {},
        minify: false,
        cssCodeSplit: false,
        rolldownOptions: {
          external: './base',
          output: { assetFileNames: '[name][extname]' },
        },
      },
    })) as Rolldown.RolldownWatcher;
    const expectCSS = (css: string) =>
      vi.waitFor(
        () => {
          const file = path.join(appDir, 'dist/style.css');
          expect(marks(fs.readFileSync(file, 'utf8'))).toContain(css);
        },
        { timeout: 3000 },
      );

    try {
      await expectCSS('padding: 1px');
      writeFiles({ 'base.ts': APP['base.ts'].replace("'1px'", "'10px'") });
      await expectCSS('padding: 10px');
    } finally {
      await watcher.close();
    }
  });

  it('gives the server the same class names', async () => {
    const classNames = (code: string) => code.match(/"ts[0-9a-f]{6,}[^"]*"/g);
    const client = classNames((await buildApp())['index.js']);
    const ssr = await buildApp({ ssr: 'main.ts' });

    expect(client).toHaveLength(2);
    expect(classNames(ssr['main.mjs'])).toEqual(client);
  });

  it('keeps the source map', async () => {
    const files = await buildApp({ sourcemap: true });
    const lines = files['index.js'].split('\n');
    const line = lines.findIndex((text) => text.includes('title)'));
    const map = new SourceMap(JSON.parse(files['index.js.map']));

    expect(map.findEntry(line, lines[line].indexOf('title)'))).toMatchObject({
      originalSource: expect.stringMatching(/card\.tsx$/),
      originalLine: APP['card.tsx'].split('\n').length - 1,
    });
  });
});

// It keeps the compiled files between runs, and the plugin is new in each.
it('compiles a file again in each run of Vitest', async () => {
  writeFiles({
    'wide.test.ts': `import { wide } from './wide';
it('is compiled', ({ task }) => { task.meta.className = wide.className; });`,
  });
  const run = async () => {
    const vitest = await startVitest(
      'test',
      [],
      { root: appDir, watch: false, globals: true, reporters: [{}] },
      viteConfig(),
    );
    await vitest.close();
    const [file] = vitest.state.getTestModules();
    expect(file.errors()).toEqual([]);
    const [test] = file.children.allTests();
    return (test.meta() as { className?: string }).className;
  };

  const before = await run();
  expect(before).toBeTruthy();
  expect(await run()).toBe(before);

  writeFiles({ 'base.ts': APP['base.ts'].replace("'1px'", "'10px'") });
  expect(await run()).not.toBe(before);
}, 60_000);

// It keeps them for its watch mode too.
it('gives new CSS to the watch mode of Vitest', async () => {
  writeFiles({
    'wide.test.ts': `import './wide';
it('has CSS', async ({ task }) => {
  const css = await import('/wide.ts.tastyle-static.css?inline');
  task.meta.css = css.default;
});`,
  });
  const vitest = await startVitest(
    'test',
    [],
    { root: appDir, watch: true, css: true, globals: true, reporters: [{}] },
    viteConfig(),
  );
  const getCSS = () => {
    const [file] = vitest.state.getTestModules();
    const [test] = file.children.allTests();
    return marks((test.meta() as { css: string }).css);
  };

  try {
    expect(getCSS()).toEqual(['padding: 1px', 'width: 100%']);

    writeFiles({ 'base.ts': APP['base.ts'].replace("'1px'", "'10px'") });
    vitest.vite.watcher.emit('change', path.join(appDir, 'base.ts'));
    await vi.waitFor(
      () => expect(getCSS()).toEqual(['padding: 10px', 'width: 100%']),
      { timeout: 30_000 },
    );
  } finally {
    await vitest.close();
  }
}, 60_000);

it('shows the source in an error', async () => {
  writeFiles({ 'card.tsx': APP['card.tsx'].replace("'#brand'", 'h as never') });

  await expect(buildApp()).rejects.toThrow('tastyStatic({ fill: h as never }');
});

describe('tastyVite in a dev server', () => {
  /**
   * The CSS modules that a page loads, in order: follows the imports, as a
   * browser does. `from` is the module that it loads first.
   */
  async function loadPage(from = '/main.ts') {
    const { port } = server!.httpServer!.address() as { port: number };
    const seen = new Set<string>();
    const styles: Record<string, string> = {};

    async function load(url: string): Promise<void> {
      if (seen.has(url)) return;
      seen.add(url);
      const response = await fetch(`http://localhost:${port}${url}`);
      const code = await response.text();
      expect(response.status, code).toBe(200);

      for (const [, imported] of code.matchAll(
        /\bimport (?:[^"]* from )?"(\/[^@][^"]*)"/g,
      )) {
        await load(imported);
      }

      const css = /^const __vite__css = (".*")$/m.exec(code);
      if (!css) return;
      const id = JSON.parse(/^const __vite__id = (".*")$/m.exec(code)![1]);
      styles[path.relative(appDir, id)] = JSON.parse(css[1]);
    }

    await load(from);

    return styles;
  }

  const markPage = async (from?: string) =>
    Object.fromEntries(
      Object.entries(await loadPage(from)).map(([id, css]) => [
        id.replace('.tastyle-static.css', ''),
        marks(css)?.join() ?? '',
      ]),
    );

  async function start(
    options?: TastyViteOptions,
    config?: InlineConfig,
  ): Promise<void> {
    server = await createServer({
      ...viteConfig(options),
      ...config,
      // The tests tell which file has changed.
      server: { host: 'localhost', port: 0, watch: null, ...config?.server },
      optimizeDeps: { noDiscovery: true },
    });
    await server.listen();
  }

  function editFile(name: string, from: string, to: string): void {
    const file = path.join(appDir, name);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(from, to));
    server!.watcher.emit('change', file);
  }

  /** Edits a file, and loads what the browser loads again. */
  async function edit(name: string, from: string, to: string) {
    const send = vi.spyOn(server!.environments.client.hot, 'send');
    editFile(name, from, to);

    const [{ updates }] = await vi.waitFor(() => {
      const call = send.mock.calls.find(([{ type }]: any[]) => type);
      expect(call).toMatchObject([{ type: 'update' }]);
      return call as any;
    });
    send.mockRestore();

    const page = {};
    for (const { path: url, timestamp } of updates) {
      Object.assign(page, await markPage(`${url}?t=${timestamp}`));
    }
    return page;
  }

  const PAGE = {
    config: '--brand-color: rgb(1 2 3)',
    'second.ts': 'margin: 2px',
    'base.ts': 'padding: 1px,margin: 1px',
    'wide.ts': 'padding: 1px,width: 100%',
    'card.tsx': '',
  };

  it('replaces the CSS of a file in its place', async () => {
    await start();
    const page = await markPage();
    expect(page).toEqual(PAGE);
    expect(Object.keys(page)).toEqual(Object.keys(PAGE));

    expect(await edit('second.ts', '2px', '20px')).toMatchObject({
      'second.ts': 'margin: 20px',
    });
    expect(await markPage()).toEqual({ ...PAGE, 'second.ts': 'margin: 20px' });
  });

  it('gives new CSS when the old one is still processed', async () => {
    const Once = vi.fn<() => Promise<void> | void>();
    await start(
      {},
      { css: { postcss: { plugins: [{ postcssPlugin: 'slow', Once }] } } },
    );
    await markPage();

    let finish!: () => void;
    Once.mockClear();
    Once.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const first = edit('second.ts', '2px', '20px');
    await vi.waitFor(() => expect(Once).toHaveBeenCalled());

    const css = server!.environments.client.moduleGraph.getModuleById(
      path.join(appDir, 'second.ts.tastyle-static.css'),
    )!;
    const { lastHMRTimestamp } = css;
    const second = edit('second.ts', '20px', '30px');
    await vi.waitFor(() =>
      expect(css.lastHMRTimestamp).not.toBe(lastHMRTimestamp),
    );
    finish();

    await first;
    expect(await second).toMatchObject({ 'second.ts': 'margin: 30px' });
  });

  it('compiles a file again when its base changes in another one', async () => {
    await start();
    await markPage();

    expect(await edit('base.ts', "'1px'", "'10px'")).toMatchObject({
      'base.ts': 'padding: 10px,margin: 1px',
      'wide.ts': 'padding: 10px,width: 100%',
    });
  });

  // Vitest turns hot updates off, and runs the tests again in its watch mode.
  it('compiles an extension again without hot updates', async () => {
    await start({}, { server: { hmr: false } });
    const className = async () =>
      (await server!.ssrLoadModule('/wide.ts')).wide.className;
    const before = await className();

    editFile('base.ts', "'1px'", "'10px'");
    await vi.waitFor(async () => expect(await className()).not.toBe(before));
  });

  // It drops the modules of the server that the browser has too, and keeps the
  // CSS of a page until it finds a CSS module among them.
  it('gives Astro the CSS and compiles for its server again', async () => {
    let css: string[] = [];
    await start(
      {},
      {
        plugins: [
          ...viteConfig().plugins!,
          {
            name: 'like-astro',
            enforce: 'post',
            hotUpdate({ modules }) {
              if (this.environment.name === 'client') return;
              css = modules.flatMap(({ id }) =>
                id!.endsWith('.css') ? path.basename(id!, '.css') : [],
              );
              return [];
            },
          },
        ],
      },
    );
    const className = async () =>
      (await server!.ssrLoadModule('/wide.ts')).wide.className;
    await markPage();
    const before = await className();

    await edit('base.ts', "'1px'", "'10px'");
    expect(css).toEqual(['base.ts.tastyle-static', 'wide.ts.tastyle-static']);
    expect(await className()).not.toBe(before);

    await edit('tasty.config.ts', ': brand', ": 'rgb(4 5 6)'");
    expect(css).toContain('config.tastyle-static');
    expect(css).toContain('base.ts.tastyle-static');
  });

  it.each([
    ['the config file', 'tasty.config.ts', ': brand', ": 'rgb(4 5 6)'"],
    ['a file it imports', 'theme.ts', '1 2 3', '4 5 6'],
  ])(
    'reads the config again after an edit of %s',
    async (_, file, from, to) => {
      await start({ configDeps: ['theme.ts'] });
      await markPage();

      expect(await edit(file, from, to)).toMatchObject({
        config: '--brand-color: rgb(4 5 6)',
      });
    },
  );

  // Vite reuses what it compiled when only an import of a file has changed.
  it('compiles a file again that imports a part of the config', async () => {
    writeFiles({
      'theme.ts': "export const gap = '2px';",
      'tasty.config.ts': `import { gap } from './theme';
export default { units: { gap } };`,
      'second.ts': `${IMPORT}import { gap } from './theme';
tastyStatic('.order', { margin: '1gap' });
console.log(gap);`,
    });
    await start({ configDeps: ['theme.ts'] });
    expect(await markPage()).toMatchObject({ 'second.ts': 'margin: 2px' });

    expect(await edit('theme.ts', '2px', '20px')).toMatchObject({
      'second.ts': 'margin: 20px',
    });
  });

  // A server that renders `tasty()` has one engine for that and for the plugin.
  it('keeps apart what the app and the plugin configure', async () => {
    const padding = () =>
      renderStyles({ padding: { _: '1x', '@app': '1q' } }, '.a')
        .map((rule) => `${rule.atRules} ${rule.declarations}`)
        .join();
    configure({
      units: { x: '3px', q: '5px' },
      states: { '@app': '@media(w > 7px)' },
    });
    const before = padding();
    expect(before).toMatch(/> 7px.*padding: 5px/);

    writeFiles({ 'second.ts': APP['second.ts'].replace('2px', '1x 1z') });
    await start({ configFile: undefined, config: { units: { z: '4px' } } });
    expect(await markPage()).toMatchObject({ 'second.ts': 'margin: 8px 4px' });
    expect(padding()).toBe(before);
  });

  it('does not repeat a warning about a configuration for each file', async () => {
    // A build in an earlier test has changed it.
    vi.stubEnv('NODE_ENV', 'development');
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    // What the app configured is applied again after each file.
    configure({ tokens: { $app: '1px' }, replaceTokens: { $app: '1px' } });
    await start({
      configFile: undefined,
      config: { tokens: { $twice: '1px' }, replaceTokens: { $twice: '1px' } },
    });

    await markPage('/second.ts');
    expect(warn.mock.calls.join()).toMatch(/Token "\$app".*Token "\$twice"/);
    warn.mockClear();
    await markPage();
    expect(warn).not.toHaveBeenCalled();

    warn.mockRestore();
    vi.unstubAllEnvs();
  });

  // As in Astro: the server compiles the page, and its HTML asks for the CSS.
  it('gives the browser new CSS when only the server compiled the file', async () => {
    await start();
    const file = '/second.ts.tastyle-static.css';
    const styles = () => markPage(file);
    const inline = async () =>
      (await server!.ssrLoadModule(`${appDir}${file}?inline`)).default;
    await server!.ssrLoadModule('/second.ts');
    expect(await styles()).toEqual({ 'second.ts': 'margin: 2px' });
    expect(await inline()).toContain('margin: 2px');

    const second = path.join(appDir, 'second.ts');
    fs.writeFileSync(second, APP['second.ts'].replace('2px', '20px'));
    server!.watcher.emit('change', second);
    await vi.waitFor(async () => {
      await server!.ssrLoadModule('/second.ts');
      expect(await styles()).toEqual({ 'second.ts': 'margin: 20px' });
    });
    expect(await inline()).toContain('margin: 20px');
  });

  // As in Nuxt, which gives both the same plugins. The one for the server can
  // be the first that compiles a file again.
  it('gives a second server the CSS that the first one made', async () => {
    const config = viteConfig();
    await start({}, config);
    const ssrServer = await createServer({
      ...config,
      server: { middlewareMode: true, ws: false, watch: null },
      optimizeDeps: { noDiscovery: true },
    });
    try {
      await markPage();
      await ssrServer.ssrLoadModule('/second.ts');

      const second = path.join(appDir, 'second.ts');
      fs.writeFileSync(second, APP['second.ts'].replace('2px', '20px'));
      ssrServer.watcher.emit('change', second);
      await vi.waitFor(async () => {
        await ssrServer.ssrLoadModule('/second.ts');
        expect(await markPage('/second.ts.tastyle-static.css')).toEqual({
          'second.ts': 'margin: 20px',
        });
      });
    } finally {
      await ssrServer.close();
    }
  });
});

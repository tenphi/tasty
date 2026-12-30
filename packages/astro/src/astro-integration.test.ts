/**
 * Guards the wiring between `tastyIntegration()` and the middleware modules it
 * registers with Astro.
 *
 * The 3.0.0 regression this covers: the integration pointed `addMiddleware()`
 * at `new URL('./astro-middleware.js', import.meta.url)`. The bundler hoisted
 * `tastyIntegration` into a shared chunk one directory above `dist/ssr/`, so
 * the URL resolved to a file that does not exist and every Astro build failed.
 * The entrypoint is now a package subpath, and the test below asserts that the
 * subpath is actually reachable — declared in `exports` and built from a file
 * that exists — rather than merely that some string was passed.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveConfig } from 'vite';
import type { EnvironmentOptions, InlineConfig } from 'vite';
import { describe, expect, it } from 'vitest';

import { getSSRCollector } from '@tastyle/core/src/ssr/async-storage';
import { tastyIntegration } from './astro';
import { SETUP_MIDDLEWARE, SETUP_MODULE } from './setup-module';

const ROOT = new URL('../', import.meta.url);

interface Registered {
  middleware: { entrypoint: string | URL; order: 'pre' | 'post' }[];
  scripts: { stage: string; content: string }[];
  configs: unknown[];
}

/** Run `astro:config:setup` against a stub and record what it registered. */
function runConfigSetup(
  options?: Parameters<typeof tastyIntegration>[0],
  command = 'build',
): Registered {
  const registered: Registered = { middleware: [], scripts: [], configs: [] };

  const hook = tastyIntegration(options).hooks['astro:config:setup'] as unknown;

  (
    hook as (arg: {
      command: string;
      config: { root: URL; srcDir: URL };
      addMiddleware: (m: Registered['middleware'][number]) => void;
      injectScript: (stage: string, content: string) => void;
      updateConfig: (config: unknown) => void;
    }) => void
  )({
    command,
    config: { root: ROOT, srcDir: new URL('src/', ROOT) },
    addMiddleware: (m) => registered.middleware.push(m),
    injectScript: (stage, content) =>
      registered.scripts.push({ stage, content }),
    updateConfig: (config) => registered.configs.push(config),
  });

  return registered;
}

function readPkg(): {
  name: string;
  exports: Record<string, { import?: string } | string>;
} {
  return JSON.parse(
    readFileSync(resolve(__dirname, '../package.json'), 'utf8'),
  );
}

describe('tastyIntegration', () => {
  it('registers middleware as a pre-order package subpath, not a relative URL', () => {
    const { middleware } = runConfigSetup();

    expect(middleware).toHaveLength(1);
    expect(middleware[0].order).toBe('pre');
    // A URL would re-introduce the 3.0.0 bug: it is resolved against the
    // location of the emitted chunk, which the bundler is free to move.
    expect(typeof middleware[0].entrypoint).toBe('string');
    expect(middleware[0].entrypoint).toBe('@tastyle/astro/middleware');
  });

  it('uses the static middleware entrypoint when islands are disabled', () => {
    const { middleware } = runConfigSetup({ islands: false });

    expect(middleware[0].entrypoint).toBe('@tastyle/astro/middleware-static');
  });

  it.each([
    {
      islands: true,
      entrypoint: '@tastyle/astro/middleware-extract',
    },
    {
      islands: false,
      entrypoint: '@tastyle/astro/middleware-extract-static',
    },
  ])(
    'uses the extraction entrypoint (islands: $islands)',
    ({ islands, entrypoint }) => {
      expect(
        runConfigSetup({ islands, css: { mode: 'extract' } }).middleware[0]
          .entrypoint,
      ).toBe(entrypoint);
    },
  );

  it('injects the hydration script only when islands are enabled', () => {
    expect(runConfigSetup().scripts).toEqual([
      {
        stage: 'before-hydration',
        content: `import "@tastyle/astro/client";`,
      },
    ]);
    expect(runConfigSetup({ islands: false }).scripts).toEqual([]);
  });

  it('names the hydration script to the optimizer of Vite', () => {
    const config = {
      vite: { optimizeDeps: { include: ['@tastyle/astro/client'] } },
    };

    expect(runConfigSetup({}, 'dev').configs).toContainEqual(config);
    expect(
      runConfigSetup({ islands: false }, 'dev').configs,
    ).not.toContainEqual(config);
  });

  /** The environments of Vite with the plugins of the integration. */
  async function resolveEnvironments(
    command: 'build' | 'dev',
    options: EnvironmentOptions = {},
  ) {
    const [{ vite }] = runConfigSetup({}, command).configs as {
      vite: InlineConfig;
    }[];
    const { environments } = await resolveConfig(
      {
        plugins: vite.plugins,
        configFile: false,
        // Astro 6 makes its environments anew, without the options of an
        // integration.
        environments: {
          client: options,
          prerender: options,
          ssr: options,
          astro: options,
        },
      },
      command === 'build' ? 'build' : 'serve',
    );
    return environments;
  }

  const SERVER_ENVIRONMENTS = ['prerender', 'ssr', 'astro'];

  it('bundles every Tasty package in a server build', async () => {
    const environments = await resolveEnvironments('build');

    for (const name of SERVER_ENVIRONMENTS) {
      const [pattern] = environments[name].resolve.noExternal as RegExp[];
      expect('@tastyle/core/internal/ssr').toMatch(pattern);
      expect('@acme/tastyle').not.toMatch(pattern);
    }
    expect(environments.client.resolve.noExternal).toEqual([]);
  });

  it('names the middleware to an optimizer of the dev server', async () => {
    // The dev server loads every package from its own importer.
    const node = await resolveEnvironments('dev');
    // The one of Cloudflare optimizes them for the server too.
    const worker = await resolveEnvironments('dev', {
      optimizeDeps: { noDiscovery: false },
    });

    for (const name of SERVER_ENVIRONMENTS) {
      expect(node[name].resolve.noExternal).toEqual([]);
      expect(node[name].optimizeDeps.include ?? []).toEqual([]);
      expect(worker[name].optimizeDeps.include).toEqual([
        '@tastyle/astro/middleware',
      ]);
    }
    expect(worker.client.optimizeDeps.include ?? []).toEqual([]);
  });

  it.each([
    { islands: true },
    { islands: false },
    { islands: true, css: { mode: 'extract' as const } },
    { islands: false, css: { mode: 'extract' as const } },
  ])(
    'registers an entrypoint that is exported and built ($options)',
    (options) => {
      const entrypoint = runConfigSetup(options).middleware[0]
        .entrypoint as string;

      const pkg = readPkg();
      expect(entrypoint.startsWith(`${pkg.name}/`)).toBe(true);

      const subpath = `.${entrypoint.slice(pkg.name.length)}`;
      const entry = pkg.exports[subpath];
      expect(
        entry,
        `${entrypoint} is not declared in package.json "exports"`,
      ).toBeDefined();

      const target =
        typeof entry === 'string' ? entry : (entry.import as string);
      expect(target).toMatch(/^\.\/dist\/.+\.js$/);

      // The build takes its entries from `exports`, each from this source file.
      const source = target.replace(/^\.\/dist\/(.+)\.js$/, '$1.ts');
      expect(existsSync(resolve(__dirname, source))).toBe(true);
    },
  );
});

describe('the option `setup` of tastyIntegration()', () => {
  type Options = NonNullable<Parameters<typeof tastyIntegration>[0]>;

  interface ModuleInfo {
    id: string;
    moduleSideEffects: boolean;
  }

  interface SetupPlugin {
    load(id: string): string | undefined;
    resolveId(
      this: {
        resolve: (...args: string[]) => Promise<{ id: string } | null>;
        getModuleInfo: (id: string) => ModuleInfo | null;
      },
      id: string,
      from?: string,
    ): Promise<unknown>;
    moduleParsed(module: ModuleInfo): void;
  }

  function integrate(options: Options) {
    const { configs, middleware, scripts } = runConfigSetup(options, 'dev');
    const [{ vite }] = configs as { vite: { plugins: SetupPlugin[] } }[];
    return { plugin: vite.plugins[0], middleware, scripts };
  }

  /** What the import of the module asks Vite for. */
  async function resolveSetup(
    setup: string | URL,
    resolve = async (id: string): Promise<{ id: string } | null> => ({ id }),
    { plugin } = integrate({ setup }),
    loaded: ModuleInfo | null = null,
  ) {
    const context = { resolve, getModuleInfo: () => loaded };
    const id = await plugin.resolveId.call(context, SETUP_MODULE);
    expect(id).toBe(`\0${SETUP_MODULE}`);

    const source = JSON.parse(
      plugin.load(id as string)!.match(/^import (".*");$/)![1],
    ) as string;
    return plugin.resolveId.call(context, source, id as string);
  }

  it.each([
    { islands: true },
    { islands: false },
    { islands: true, css: { mode: 'extract' as const } },
    { islands: false, css: { mode: 'extract' as const } },
  ])('loads the module before the middleware (%o)', async (options) => {
    const { plugin, middleware } = integrate({ ...options, setup: './a.ts' });
    expect(middleware).toEqual([
      { entrypoint: SETUP_MIDDLEWARE, order: 'pre' },
    ]);

    const [{ entrypoint }] = runConfigSetup(options).middleware;
    expect(plugin.load(`\0${SETUP_MIDDLEWARE}`)).toBe(
      `import "${SETUP_MODULE}";\nexport { onRequest } from "${String(entrypoint)}";`,
    );
  });

  it('loads the module in the browser only for islands', () => {
    const page = { stage: 'page-ssr', content: `import "${SETUP_MODULE}";` };
    expect(integrate({ setup: './a.ts' }).scripts).toEqual([
      page,
      {
        stage: 'before-hydration',
        content: `import "@tastyle/astro/client";`,
      },
      { stage: 'before-hydration', content: `import "${SETUP_MODULE}";` },
    ]);
    expect(integrate({ setup: './a.ts', islands: false }).scripts).toEqual([
      page,
    ]);
  });

  const inRoot = (path: string) => fileURLToPath(new URL(path, ROOT));

  it.each([
    ['./src/tasty-setup.ts', inRoot('src/tasty-setup.ts')],
    ['../tasty-setup.ts', inRoot('../tasty-setup.ts')],
    [new URL('src/tasty-setup.ts', ROOT), inRoot('src/tasty-setup.ts')],
    ['@/tasty-setup', '@/tasty-setup'],
    ['@acme/ui/tasty-setup', '@acme/ui/tasty-setup'],
    ['C:\\app\\tasty-setup.ts', 'C:/app/tasty-setup.ts'],
  ])('imports %s', async (setup, id) => {
    expect(await resolveSetup(setup)).toEqual({ id });
  });

  // For a package with `sideEffects: false`.
  it('keeps the module in a build, whichever import loads it first', async () => {
    const id = '@acme/ui/tasty-setup';
    const module = () => ({ id, moduleSideEffects: false });

    const loaded = module();
    const app = integrate({ setup: id });
    await resolveSetup(id, undefined, app, loaded);
    expect(loaded.moduleSideEffects).toBe(true);

    const parsed = module();
    app.plugin.moduleParsed(parsed);
    expect(parsed.moduleSideEffects).toBe(true);

    const other = { ...module(), id: '@acme/ui' };
    app.plugin.moduleParsed(other);
    expect(other.moduleSideEffects).toBe(false);
  });

  it('names the option when there is no such module', async () => {
    await expect(
      resolveSetup('./src/missing.ts', async () => null),
    ).rejects.toThrow(
      `[Tasty] tastyIntegration() can't find the module in its option \`setup\`: "./src/missing.ts".`,
    );
  });

  it('takes no configuration object', () => {
    expect(() => integrate({ setup: { units: {} } as never })).toThrow(
      'The option `setup` of tastyIntegration() is the path of the module',
    );
  });
});

describe('astro middleware entrypoints', () => {
  /**
   * Render a page through `onRequest`, collecting one style chunk so the
   * middleware has both CSS and a rendered class name to emit.
   */
  async function render(
    onRequest: (
      context: { isPrerendered?: boolean },
      next: () => Promise<Response>,
    ) => Promise<Response>,
  ): Promise<string> {
    const next = async () => {
      const collector = getSSRCollector();
      const { className } = collector!.allocateClassName('t');
      collector!.collectChunk('t', className, [
        { $: '', declarations: { color: 'red' } },
      ] as never);

      return new Response('<html><head></head><body>hi</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };

    return (await onRequest({}, next)).text();
  }

  /**
   * Each variant must bake its transfer-cache setting in. The integration runs
   * when the Astro config is loaded, while the middleware is evaluated in the
   * server runtime — a different process for built output — so module-level
   * state set by the former never reaches the latter.
   */
  it('emits the class-list transfer script', async () => {
    const { onRequest } = await import('./astro-middleware');
    const html = await render(onRequest);

    expect(html).toContain('<style data-tastyle-ssr>');
    // The router of Astro runs an equal script again only with the attribute.
    expect(html).toContain('<script data-astro-rerun>(window.__TASTY__');
  });

  it('emits no client JS in the static variant', async () => {
    const { onRequest } = await import('./astro-middleware-static');
    const html = await render(onRequest);

    expect(html).toContain('<style data-tastyle-ssr>');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('window.__TASTY__');
  });

  it('emits extraction metadata only while prerendering', async () => {
    const { onRequest } = await import('./astro-middleware-extract-static');

    const renderWithContext = async (isPrerendered: boolean) => {
      const next = async () => {
        const collector = getSSRCollector();
        const { className } = collector!.allocateClassName('extract');
        collector!.collectChunk('extract', className, [
          { $: '', declarations: { color: 'red' } },
        ] as never);
        return new Response('<html><head></head><body></body></html>', {
          headers: { 'content-type': 'text/html' },
        });
      };
      return (await onRequest({ isPrerendered } as never, next)).text();
    };

    expect(await renderWithContext(true)).toContain('data-tastyle-extract');
    expect(await renderWithContext(false)).not.toContain(
      'data-tastyle-extract',
    );
  });
});

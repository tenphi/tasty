/**
 * The harness tools that read the app's config: tasty:config, which lists the
 * names it defines, and tasty:config-sync, which checks tasty.config against
 * them. The queries run against the source, so they need no build; the CLI
 * tests run only once `dist/` exists, as in CI after `pnpm build`.
 */
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  inspect,
  InspectError,
  overview,
  recipes,
  states,
  sync,
  tokens,
} from '../harness/dev.harnesspm/scripts/inspect.mjs';
import { readLintConfig } from '../harness/dev.harnesspm/scripts/tasty-config.mjs';

import type * as Core from './core';

const ROOT = join(__dirname, '..');
const SCRIPTS = join(ROOT, 'harness/dev.harnesspm/scripts');

/** A fresh copy of Tasty for every test, so configure() starts unlocked. */
async function freshTasty(): Promise<typeof Core> {
  vi.resetModules();
  const t = await import('./core');
  t.resetConfig();
  return t;
}

/** What `loadProject()` hands the queries, around a configured Tasty. */
async function setupCtx(
  config: Parameters<typeof Core.configure>[0],
  extra: Record<string, unknown> = {},
) {
  const t = await freshTasty();
  const defaults = t.inspectConfig();
  t.configure(config);
  return {
    t,
    defaults,
    cwd: ROOT,
    loaded: [{ module: './setup.ts', configured: 'on import' }],
    ...extra,
  };
}

/** The error a query throws, to check its message and exit code. */
function thrown(query: () => unknown): InspectError {
  try {
    query();
  } catch (error) {
    if (error instanceof InspectError) return error;
    throw error;
  }
  throw new Error('expected the query to throw');
}

describe('tasty:config queries', () => {
  const config = {
    states: { '@mobile': '@media(w < 768px)' },
    units: { cols: 'calc(100% / 12)' },
    tokens: {
      '#primary': { '': '#7a4cff', '@dark': '#a78bfa' },
      '$sidebar-width': '280px',
    },
    replaceTokens: { '$card-padding': '4x' },
    presets: { h1: { fontSize: '32px', lineHeight: '1.2' } },
    recipes: { card: { padding: '4x', fill: '#primary' } },
  };

  it('lists what the project defines, apart from the built-ins', async () => {
    const names = overview(await setupCtx(config));

    expect(names).toMatchObject({
      colorTokens: ['#primary'],
      valueTokens: ['$sidebar-width', '$card-padding'],
      presets: ['h1'],
      recipes: ['card'],
      states: ['@mobile'],
      customUnits: ['cols'],
    });
    expect(names.builtInTokens).toEqual(
      expect.arrayContaining(['#white', '$gap', '#clear']),
    );
  });

  it('gives each token its value, CSS variable and source', async () => {
    const ctx = await setupCtx(config);
    const byName = Object.fromEntries(
      tokens(ctx).map((entry: { name: string }) => [entry.name, entry]),
    );

    expect(byName['#primary']).toEqual({
      name: '#primary',
      cssVar: '--primary-color',
      value: { '': '#7a4cff', '@dark': '#a78bfa' },
      source: 'tokens',
    });
    expect(byName['$h1-font-size']).toMatchObject({ source: 'preset h1' });
    expect(byName['$card-padding']).toMatchObject({
      source: 'replaceTokens',
      replacedAtParseTime: true,
    });
    expect(byName['$gap']).toMatchObject({
      cssVar: '--gap',
      source: 'built-in',
    });
    expect(tokens(ctx, { search: '#PRIM' })).toEqual([
      expect.objectContaining({ name: '#primary' }),
    ]);
  });

  it('answers an unknown name with the known ones, and exit code 1', async () => {
    const ctx = await setupCtx(config);
    const token = thrown(() => tokens(ctx, { name: '#brand' }));
    const recipe = thrown(() => recipes(ctx, { name: 'elevated' }));

    expect(token.exitCode).toBe(1);
    expect(token.message).toContain('Unknown token "#brand"');
    expect(token.message).toContain('#primary');
    expect(token.message).not.toContain('$sidebar-width');
    expect(recipe.message).toContain('Unknown recipe "elevated". Known: card.');
    expect(thrown(() => tokens(ctx, { name: 'primary' })).message).toContain(
      '"#primary"',
    );
  });

  it('tells a preset by its name, also one that ends like a suffix', async () => {
    const ctx = await setupCtx({
      presets: { 'h1-bold': { fontSize: '32px', fontWeight: '700' } },
    });
    const byName = Object.fromEntries(
      tokens(ctx).map((entry: { name: string }) => [entry.name, entry]),
    );

    expect(byName['$h1-bold-font-weight']).toMatchObject({
      source: 'preset h1-bold',
    });
    expect(overview(ctx).valueTokens).toEqual([]);
  });

  it('leaves the built-in parse functions out of the overview', async () => {
    const ctx = await setupCtx({
      functions: { double: (groups) => `calc(2 * ${groups[0].output})` },
    });

    expect(overview(ctx).functions).toEqual(['double']);
    expect(states(ctx).functions).toEqual(
      expect.arrayContaining(['double', ...ctx.defaults.functions]),
    );
  });

  it('reads a copy of Tasty from before inspectConfig()', async () => {
    const t = await freshTasty();
    const legacy = { ...t, inspectConfig: undefined };
    const defaults = inspect(legacy);
    t.configure(config);
    const ctx = { ...(await setupCtx(config)), t: legacy, defaults };

    expect(inspect(legacy).functions).toBeNull();
    expect(overview(ctx)).toMatchObject({
      colorTokens: ['#primary'],
      functions: [],
    });
    expect(tokens(ctx, { name: '$gap' })).toEqual([
      expect.objectContaining({ source: 'built-in' }),
    ]);
  });

  it('describes a function unit by name', async () => {
    const result = states(await setupCtx(config));

    expect(result.states).toEqual({ '@mobile': '@media(w < 768px)' });
    expect(result.units).toMatchObject({
      x: '8px',
      cols: 'calc(100% / 12)',
      sf: 'function sf()',
    });
  });

  describe('config sync', () => {
    // A package with its own tasty.config under a parent folder's, like a
    // monorepo, over a fake @tenphi/tasty that lists built-in names.
    let dir: string;
    const write = (file: string, text: unknown) => {
      mkdirSync(join(dir, file, '..'), { recursive: true });
      writeFileSync(
        join(dir, file),
        typeof text === 'string' ? text : JSON.stringify(text),
      );
    };
    beforeAll(() => {
      dir = realpathSync(mkdtempSync(join(tmpdir(), 'tasty-sync-')));
      write('package.json', {});
      write('node_modules/@tenphi/tasty/package.json', {});
      write('node_modules/@tenphi/tasty/tasty.config.json', {
        tokens: ['#white', '$gap', '#tasty-only'],
        setup: './not-the-app.js',
      });
      write('node_modules/@acme/ds/package.json', {});
      write('node_modules/@acme/ds/tasty.config.json', {
        states: ['@tablet'],
      });
      write('node_modules/@acme/ds/configs/strict.json', {
        recipes: ['elevated'],
      });
      write('tasty.config.json', {
        extends: '@acme/ds',
        setup: './src/setup.mjs',
        tokens: ['#primary'],
      });
      write('src/base.config.json', { states: ['@mobile'], recipes: 'card' });
      write(
        'src/tasty.config.mjs',
        `export default {
          extends: './base.config.json',
          tokens: ['#danger', '$Title'],
          recipes: ['card', 'elevated'],
          units: false,
          funcs: ['double'],
        };\n`,
      );
      write('other/package.json', {});
      write('other/tasty.config.json', { extends: '@acme/ds/configs/strict' });
      write('missing/package.json', {});
      write('missing/tasty.config.json', { extends: '@acme/none' });
      write('broken/package.json', {});
      write('broken/tasty.config.json', { extends: './nope.json' });
      write('empty/package.json', {});
    });
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    it('reads every tasty.config the ESLint plugin reads, merged as it merges them', async () => {
      const result = await readLintConfig(join(dir, 'src'));

      expect(result.file).toBe(join(dir, 'src/tasty.config.mjs'));
      expect(result.files).toEqual([
        join(dir, 'node_modules/@acme/ds/tasty.config.json'),
        join(dir, 'tasty.config.json'),
        join(dir, 'src/base.config.json'),
        join(dir, 'src/tasty.config.mjs'),
      ]);
      expect(result.config).toEqual({
        tokens: [
          '#white',
          '$gap',
          '#tasty-only',
          '#primary',
          '#danger',
          '$Title',
        ],
        states: ['@tablet', '@mobile'],
        recipes: ['card', 'elevated'],
        units: false,
        functions: ['double'],
        setup: [join(dir, 'src/setup.mjs')],
        setupFile: join(dir, 'tasty.config.json'),
      });
      expect([...result.builtIn]).toEqual(['#white', '$gap', '#tasty-only']);
      expect(result.warnings).toEqual([
        expect.stringContaining("'recipes' must be a list of names"),
      ]);
    });

    it('resolves extends the way the ESLint plugin does', async () => {
      const subpath = await readLintConfig(join(dir, 'other'));
      const missing = await readLintConfig(join(dir, 'missing'));
      const broken = await readLintConfig(join(dir, 'broken'));

      expect(subpath.config.recipes).toEqual(['elevated']);
      expect(missing.warnings).toEqual([
        expect.stringContaining(
          "names '@acme/none', which has no tasty.config",
        ),
      ]);
      expect(broken.error).toContain('which is not a file');
      expect(await readLintConfig(join(dir, 'empty'))).toBeUndefined();
    });

    it('reports drift both ways, and leaves built-ins alone', async () => {
      const tastyConfig = await readLintConfig(join(dir, 'src'));
      const report = sync(
        await setupCtx(
          {
            ...config,
            replaceTokens: { '$card-padding': '4x', $Title: 'Hello' },
          },
          { tastyConfig, cwd: join(dir, 'src') },
        ),
      );

      expect(report.file).toBe('tasty.config.mjs');
      expect(report.alsoRead).toEqual([
        '../node_modules/@acme/ds/tasty.config.json',
        '../tasty.config.json',
        'base.config.json',
      ]);
      expect(report.inSync).toBe(false);
      // `$Title` is the replace token Tasty keeps as `$title`; `#tasty-only`
      // comes from Tasty's own config.
      expect(report.lists.tokens).toEqual({
        missingFromTastyConfig: ['$sidebar-width', '$card-padding'],
        notDefinedAtRuntime: ['#danger'],
      });
      expect(report.lists.states).toEqual({
        missingFromTastyConfig: [],
        notDefinedAtRuntime: ['@tablet'],
      });
      expect(report.lists.recipes).toEqual({
        missingFromTastyConfig: [],
        notDefinedAtRuntime: ['elevated'],
      });
      expect(report.lists.functions).toEqual({
        missingFromTastyConfig: [],
        notDefinedAtRuntime: ['double'],
      });
      expect(report.lists.units).toMatchObject({ checked: false });
      expect(report.lists.presets).toMatchObject({ checked: false });
    });

    it('cannot compare without a tasty.config or a setup that configures Tasty', async () => {
      const tastyConfig = await readLintConfig(join(dir, 'src'));
      const ctx = await setupCtx(config, { cwd: dir });
      const noFile = thrown(() => sync(ctx));
      const noSetup = thrown(() => sync({ ...ctx, tastyConfig, loaded: [] }));
      const nothing = thrown(() =>
        sync({
          ...ctx,
          tastyConfig,
          loaded: [{ module: './src/setup.mjs', configured: 'nothing' }],
        }),
      );

      expect(noFile.exitCode).toBe(2);
      expect(noFile.message).toContain('No tasty.config file');
      expect(noSetup.exitCode).toBe(2);
      expect(noSetup.message).toContain('No setup loaded');
      expect(nothing.exitCode).toBe(2);
      expect(nothing.message).toContain('./src/setup.mjs configured nothing');
    });

    it('cannot list the parse functions of an older copy of Tasty', async () => {
      const tastyConfig = await readLintConfig(join(dir, 'src'));
      const ctx = await setupCtx(config, { tastyConfig, cwd: dir });
      const legacy = { ...ctx.t, inspectConfig: undefined };

      expect(sync({ ...ctx, t: legacy }).lists.functions).toEqual({
        checked: false,
        reason: 'this copy of Tasty cannot list them',
      });
    });
  });
});

const BUILD = join(ROOT, 'dist/core/index.js');

describe.runIf(existsSync(BUILD))(
  'tasty:config CLIs (needs pnpm build)',
  () => {
    let project: string;
    const write = (file: string, text: string) =>
      writeFileSync(join(project, file), text);
    const run = (script: string, ...args: string[]) => {
      const result = spawnSync(
        process.execPath,
        [join(SCRIPTS, script), ...args],
        {
          cwd: project,
          encoding: 'utf8',
          env: { ...process.env, HARNESSPM_PROJECT_DIR: project },
        },
      );
      return {
        code: result.status,
        stdout: result.stdout,
        stderr: result.stderr,
      };
    };

    // A project that depends on this build, with its setup named in tasty.config.
    beforeEach(() => {
      project = realpathSync(mkdtempSync(join(tmpdir(), 'tasty-config-')));
      mkdirSync(join(project, 'node_modules/@tenphi'), { recursive: true });
      symlinkSync(ROOT, join(project, 'node_modules/@tenphi/tasty'), 'dir');
      mkdirSync(join(project, 'src'));
      write('package.json', '{ "type": "module" }');
      write(
        'tasty.config.mjs',
        "export default { setup: './src/setup.mjs', tokens: ['#primary'], recipes: ['card'] };\n",
      );
      write(
        'src/setup.mjs',
        "import { configure } from '@tenphi/tasty/core';\nconfigure({ tokens: { '#primary': '#7a4cff' }, recipes: { card: { padding: '4x' } } });\n",
      );
    });
    afterEach(() => rmSync(project, { recursive: true, force: true }));

    it('loads the setup that tasty.config names', () => {
      const { code, stdout } = run('config.mjs', '--json');
      const result = JSON.parse(stdout);

      expect(code).toBe(0);
      expect(result.setupFrom).toBe('tasty.config.mjs');
      expect(result.setup).toMatchObject([
        { module: './src/setup.mjs', configured: 'on import' },
      ]);
      expect(result.colorTokens).toEqual(['#primary']);
      expect(result.recipes).toEqual(['card']);
      expect(result.warnings).toEqual([]);
    });

    it('sees a setup that defines only tokens', () => {
      write(
        'src/setup.mjs',
        "import { configure } from '@tenphi/tasty/core';\nconfigure({ tokens: { '#primary': '#7a4cff' } });\n",
      );
      const result = JSON.parse(run('config.mjs', '--json').stdout);

      expect(result.setup[0].configured).toBe('on import');
      expect(result.warnings).toEqual([]);
    });

    it('prints one token, and exits with 1 for an unknown one', () => {
      const known = run('config.mjs', 'tokens', '#primary');
      const unknown = run('config.mjs', 'tokens', '#brand');

      expect(known.stdout).toContain(
        'setup ./src/setup.mjs (from tasty.config.mjs)',
      );
      expect(known.stdout).toContain(
        '#primary: #7a4cff (--primary-color, tokens)',
      );
      expect(unknown.code).toBe(1);
      expect(unknown.stderr).toContain(
        'Unknown token "#brand". Known: #primary, #clear,',
      );
    });

    it('keeps --json output clean when the setup logs', () => {
      write(
        'src/setup.mjs',
        "import { configure } from '@tenphi/tasty/core';\nconsole.log('hello from the app');\nconfigure({ tokens: { '#primary': '#fff' } });\n",
      );
      const { stdout, stderr } = run('config.mjs', '--json');

      expect(JSON.parse(stdout).colorTokens).toEqual(['#primary']);
      expect(stderr).toContain('hello from the app');
    });

    it('exits with 0 when tasty.config matches, and 1 when it drifts', () => {
      const inSync = run('config-sync.mjs');
      write(
        'src/setup.mjs',
        "import { configure } from '@tenphi/tasty/core';\nconfigure({ tokens: { '#primary': '#fff', '#surface': '#eee' } });\n",
      );
      const drift = run('config-sync.mjs');

      expect(inSync.code).toBe(0);
      expect(inSync.stdout).toContain('tokens: in sync');
      expect(inSync.stdout).toContain('In sync.');
      expect(drift.code).toBe(1);
      expect(drift.stdout).toContain(
        'tokens: missing from tasty.config: #surface',
      );
      expect(drift.stdout).toContain('recipes: not defined at runtime: card');
    });

    it('exits with 2 when there is nothing to compare', () => {
      rmSync(join(project, 'tasty.config.mjs'));
      const noConfig = run('config-sync.mjs', '--setup', './src/setup.mjs');
      write('tasty.config.mjs', "export default { tokens: ['#primary'] };\n");
      const noSetup = run('config-sync.mjs');

      expect(noConfig.code).toBe(2);
      expect(noConfig.stderr).toContain('No tasty.config file');
      expect(noSetup.code).toBe(2);
      expect(noSetup.stderr).toContain('No setup loaded');
    });

    it('gives tasty:styles the same setup', () => {
      const result = JSON.parse(
        run('styles.mjs', '{"recipe":"card","fill":"#primary"}', '--json')
          .stdout,
      );

      expect(result.setupFrom).toBe('tasty.config.mjs');
      expect(result.css).toContain('padding: 32px');
      expect(result.warnings).toEqual([]);
    });
  },
);

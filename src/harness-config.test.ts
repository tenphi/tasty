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
  InspectError,
  overview,
  recipes,
  states,
  sync,
  tokens,
} from '../harness/dev.harnesspm/scripts/inspect.mjs';
import { readTastyConfig } from '../harness/dev.harnesspm/scripts/tasty-config.mjs';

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
    let dir: string;
    beforeAll(() => {
      dir = realpathSync(mkdtempSync(join(tmpdir(), 'tasty-sync-')));
      writeFileSync(
        join(dir, 'base.config.json'),
        JSON.stringify({ tokens: ['#primary', '#white'], states: ['@mobile'] }),
      );
      writeFileSync(
        join(dir, 'tasty.config.mjs'),
        `export default {
          extends: './base.config.json',
          setup: './src/setup.mjs',
          tokens: ['#danger'],
          recipes: ['card', 'elevated'],
          units: false,
        };\n`,
      );
    });
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    it('reads a tasty.config with what it extends', async () => {
      const result = await readTastyConfig(join(dir, 'tasty.config.mjs'));

      expect(result.files).toEqual([
        join(dir, 'base.config.json'),
        join(dir, 'tasty.config.mjs'),
      ]);
      expect(result.config).toEqual({
        tokens: ['#primary', '#white', '#danger'],
        states: ['@mobile'],
        recipes: ['card', 'elevated'],
        units: false,
        setup: [join(dir, 'src/setup.mjs')],
      });
    });

    it('reports drift both ways, and leaves built-ins alone', async () => {
      const tastyConfig = await readTastyConfig(join(dir, 'tasty.config.mjs'));
      const report = sync(await setupCtx(config, { tastyConfig, cwd: dir }));

      expect(report.file).toBe('tasty.config.mjs');
      expect(report.extends).toEqual(['base.config.json']);
      expect(report.inSync).toBe(false);
      expect(report.lists.tokens).toEqual({
        missingFromTastyConfig: ['$sidebar-width', '$card-padding'],
        notDefinedAtRuntime: ['#danger'],
      });
      expect(report.lists.recipes).toEqual({
        missingFromTastyConfig: [],
        notDefinedAtRuntime: ['elevated'],
      });
      expect(report.lists.units).toMatchObject({ checked: false });
      expect(report.lists.presets).toMatchObject({ checked: false });
    });

    it('cannot compare without a tasty.config or a setup', async () => {
      const tastyConfig = await readTastyConfig(join(dir, 'tasty.config.mjs'));
      const ctx = await setupCtx(config, { cwd: dir });
      const noFile = thrown(() => sync(ctx));
      const noSetup = thrown(() => sync({ ...ctx, tastyConfig, loaded: [] }));

      expect(noFile.exitCode).toBe(2);
      expect(noFile.message).toContain('No tasty.config file');
      expect(noSetup.exitCode).toBe(2);
      expect(noSetup.message).toContain('No setup loaded');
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

/**
 * The harness tools that read the app's config: tasty:config, which lists the
 * names it defines, and tasty:config-sync, which checks tasty.config against
 * them. The queries run against the source, so they need no build; the CLI
 * tests run only once @tastyle/core is built, as in CI after `pnpm build`.
 */
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { resolveTasty } from '../bin/config-files.mjs';
import {
  InspectError,
  overview,
  recipes,
  states,
  sync,
  tokens,
} from '../bin/inspect.mjs';
import { readLintConfig, readSetupConfig } from '../bin/tasty-config.mjs';

import type * as Core from '@tastyle/core';
import { freshTasty } from '@tastyle/core/src/test/fresh-tasty';

const ROOT = join(__dirname, '..');
/** The folder of the packages, each named after its package. */
const PACKAGES = join(ROOT, '..');
const TASTY_BIN = join(ROOT, 'bin/tasty.mjs');

/** Every package that an app can list to get the engine. */
const engineDependents = readdirSync(PACKAGES)
  .map((name) => join(PACKAGES, name, 'package.json'))
  .filter((path) => existsSync(path))
  .map((path) => JSON.parse(readFileSync(path, 'utf8')))
  .filter(({ dependencies }) => dependencies?.['@tastyle/core'])
  .map(({ name }) => name as string)
  .filter((name) => name.startsWith('@tastyle/'));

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
      '#primary': { _: '#7a4cff', '@dark': '#a78bfa' },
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
      value: { _: '#7a4cff', '@dark': '#a78bfa' },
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

  it('names the CSS variable as the engine writes it', async () => {
    const ctx = await setupCtx({
      tokens: { '#Brand': 'red', $2XL: '40px', $myGap: '4px' },
    });
    const names = tokens(ctx).map((entry: { cssVar?: string }) => entry.cssVar);

    expect(names).toEqual(
      expect.arrayContaining(['--brand-color', '--2xl', '--myGap']),
    );
  });

  it('finds a token by every name that the engine reads as it', async () => {
    const ctx = await setupCtx({
      tokens: { '#Brand': 'red', $myGap: '4px' },
      replaceTokens: { $cardPadding: '4x' },
    });
    const find = (name: string) => tokens(ctx, { name })[0].name;

    expect(find('#brand')).toBe('#Brand');
    expect(find('$MyGap')).toBe('$myGap');
    expect(find('$cardPadding')).toBe('$cardpadding');
    // Another case after the first letter is another custom property.
    expect(() => find('$mygap')).toThrow('Unknown token "$mygap"');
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
    // monorepo, over a fake @tastyle/core that lists built-in names.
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
      write('node_modules/@tastyle/core/package.json', {});
      // A .ts file under node_modules: Node strips no types there.
      write(
        'node_modules/@tastyle/core/tasty.config.ts',
        `// Tasty's built-in names.
        export default {
          tokens: ['#white', '$gap', '#tasty-only'],
          setup: './not-the-app.js',
        } satisfies Record<string, unknown>;\n`,
      );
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
      write('src/base.config.json', {
        extends: '@acme/ds',
        states: ['@mobile'],
        recipes: 'card',
      });
      write(
        'src/tasty.config.mjs',
        `export default {
          extends: './base.config.json',
          tokens: ['#danger', '$Title'],
          recipes: ['card', 'elevated'],
          units: false,
          functions: ['double'],
        };\n`,
      );
      write('other/package.json', {});
      write('other/tasty.config.json', { extends: '@acme/ds/configs/strict' });
      write('missing/package.json', {});
      write('missing/tasty.config.json', { extends: '@acme/none' });
      write('broken/package.json', {});
      write('broken/tasty.config.json', { extends: './nope.json' });
      write('empty/package.json', {});
      write('named/package.json', {});
      write('named/tasty.config.mjs', "export const tokens = ['#named'];\n");
      // jiti cannot load it, so it is read as text, as the plugin does.
      write('text/package.json', {});
      write(
        'text/tasty.config.ts',
        "import { brand } from './missing';\nexport default { tokens: ['#text'] } satisfies Config;\n",
      );
      write('bad-setup/package.json', {});
      write('bad-setup/tasty.config.json', { setup: true, tokens: ['#a'] });
      write('.git/HEAD', 'ref: refs/heads/main\n');
      write('packages/app/package.json', {});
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
        expect.stringContaining(
          "ignoring 'recipes', which must be a list of names",
        ),
      ]);
      expect(result.setupWarnings).toEqual([]);
    });

    it('resolves extends the way the ESLint plugin does', async () => {
      const subpath = await readLintConfig(join(dir, 'other'));
      const missing = await readLintConfig(join(dir, 'missing'));
      const broken = await readLintConfig(join(dir, 'broken'));

      expect(subpath.config.recipes).toEqual(['elevated']);
      expect(missing.warnings).toEqual([
        expect.stringContaining(
          "names '@acme/none', which cannot be resolved from",
        ),
      ]);
      expect(broken.error).toContain('which is not a file');
      expect(await readLintConfig(join(dir, 'empty'))).toBeUndefined();
    });

    it('follows extends through a package that pnpm links', async () => {
      // Only the real folder of the kit has the package the kit extends.
      const store = 'store/kit/node_modules/@acme';
      write(`${store}/kit/package.json`, {});
      write(`${store}/kit/tasty.config.json`, { extends: '@acme/base' });
      write(`${store}/base/package.json`, {});
      write(`${store}/base/tasty.config.json`, { presets: ['h1'] });
      write('linked/package.json', {});
      write('linked/tasty.config.json', { extends: '@acme/kit' });
      mkdirSync(join(dir, 'linked/node_modules/@acme'), { recursive: true });
      symlinkSync(
        join(dir, store, 'kit'),
        join(dir, 'linked/node_modules/@acme/kit'),
        'junction',
      );

      const result = await readLintConfig(join(dir, 'linked'));

      expect(result.config.presets).toEqual(['h1']);
      expect(result.warnings).toEqual([]);
    });

    it.each(engineDependents)('finds the engine next to %s', (name) => {
      // pnpm links the app's own dependencies only. The engine is next to the
      // real folder of the package that the app lists.
      const store = `store/${name}/node_modules`;
      const app = `strict/${name}`;
      write(`${store}/${name}/package.json`, {});
      write(`${store}/@tastyle/core/package.json`, {});
      write(`${app}/package.json`, {});
      mkdirSync(join(dir, app, 'node_modules/@tastyle'), { recursive: true });
      symlinkSync(
        join(dir, store, name),
        join(dir, app, 'node_modules', name),
        'junction',
      );

      expect(resolveTasty(join(dir, app))).toBe(
        join(dir, store, '@tastyle/core'),
      );
    });

    it('asks only Yarn PnP in its projects, not node_modules', async () => {
      // PnP sets this version, and adds this module to every project. Here it is
      // a fake one, which ignores one folder and knows one package.
      process.versions.pnp = '3';
      onTestFinished(() => {
        delete process.versions.pnp;
      });
      write('pnp/node_modules/pnpapi/package.json', {});
      write(
        'pnp/node_modules/pnpapi/index.js',
        `const { join } = require('node:path');
        exports.findPackageLocator = (path) =>
          path.includes('ignored') ? null : { name: 'app' };
        exports.resolveToUnqualified = (name) => {
          if (name !== '@acme/listed') throw new Error('not listed');
          return join(__dirname, '../../cache', name);
        };\n`,
      );
      write('pnp/cache/@acme/listed/tasty.config.json', { presets: ['h2'] });
      for (const name of ['listed', 'unlisted']) {
        const copy = `pnp/node_modules/@acme/${name}`;
        write(`${copy}/package.json`, {});
        write(`${copy}/tasty.config.json`, { presets: ['h3'] });
      }
      const read = (folder: string, name: string) => {
        write(`pnp/${folder}/package.json`, {});
        write(`pnp/${folder}/tasty.config.json`, { extends: name });
        return readLintConfig(join(dir, 'pnp', folder));
      };

      const listed = await read('listed', '@acme/listed');
      const unlisted = await read('unlisted', '@acme/unlisted');
      const ignored = await read('ignored', '@acme/listed');

      expect(listed.config.presets).toEqual(['h2']);
      expect(listed.warnings).toEqual([]);
      expect(unlisted.config.presets).toBeUndefined();
      expect(unlisted.warnings).toEqual([
        expect.stringContaining(
          "names '@acme/unlisted', which cannot be resolved from",
        ),
      ]);
      expect(ignored.config.presets).toEqual(['h3']);
    });

    it('loads configs as the ESLint plugin does', async () => {
      const named = await readLintConfig(join(dir, 'named'));
      const text = await readLintConfig(join(dir, 'text'));
      const badSetup = await readLintConfig(join(dir, 'bad-setup'));

      expect(named.config.tokens).toContain('#named');
      expect(text.config.tokens).toContain('#text');
      expect(badSetup.config).not.toHaveProperty('setup');
      expect(badSetup.config.tokens).toContain('#a');
      expect(badSetup.setupWarnings).toEqual([
        expect.stringContaining("'setup' must be a module path"),
      ]);
    });

    it("takes setup from a monorepo's root config for a package without one", async () => {
      const app = join(dir, 'packages/app');
      const root = await readSetupConfig(app);

      expect(await readLintConfig(app)).toBeUndefined();
      expect(root.config.setup).toEqual([join(dir, 'src/setup.mjs')]);
      expect(root.config.setupFile).toBe(join(dir, 'tasty.config.json'));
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
      expect(noFile.message).toContain('No tasty.config in this package');
      expect(noSetup.exitCode).toBe(2);
      expect(noSetup.message).toContain('No setup loaded');
      expect(nothing.exitCode).toBe(2);
      expect(nothing.message).toContain('./src/setup.mjs configured nothing');
    });

    it('finds a unit with capitals, which Tasty keeps in lowercase', async () => {
      const tastyConfig = {
        ...(await readLintConfig(join(dir, 'other'))),
        config: { units: ['gridStep'], functions: ['toRem'] },
      };
      const report = sync(
        await setupCtx(
          { units: { gridStep: '4px' }, functions: { toRem: () => '1rem' } },
          { tastyConfig, cwd: join(dir, 'other') },
        ),
      );
      const inSync = { missingFromTastyConfig: [], notDefinedAtRuntime: [] };

      expect(report.lists).toMatchObject({ units: inSync, functions: inSync });
    });

    it('checks units and functions even when the config leaves them out, as lint does', async () => {
      const tastyConfig = await readLintConfig(join(dir, 'other'));
      const report = sync(
        await setupCtx(config, { tastyConfig, cwd: join(dir, 'other') }),
      );
      const emptyStates = sync(
        await setupCtx(config, {
          cwd: dir,
          tastyConfig: { ...tastyConfig, config: { states: [] } },
        }),
      );

      expect(report.lists.units).toEqual({
        missingFromTastyConfig: ['cols'],
        notDefinedAtRuntime: [],
      });
      expect(report.lists.functions).toEqual({
        missingFromTastyConfig: [],
        notDefinedAtRuntime: [],
      });
      expect(report.lists.states).toEqual({
        checked: false,
        reason: 'not listed, so lint does not check these names',
      });
      expect(emptyStates.lists.states).toEqual({
        checked: false,
        reason: 'the list is empty, so lint does not check these names',
      });
    });
  });
});

const BUILD = join(PACKAGES, 'core/dist/index.js');
/** On CI, a missing build fails these tests instead of skipping them. */
const runBuilt = Boolean(process.env.CI) || existsSync(BUILD);

describe.runIf(runBuilt)(
  'tastyle config and config-sync (needs pnpm build)',
  () => {
    let project: string;
    const write = (file: string, text: string) =>
      writeFileSync(join(project, file), text);
    const run = (command: string, ...args: string[]) => {
      const result = spawnSync(
        process.execPath,
        [TASTY_BIN, command, ...args],
        {
          cwd: project,
          encoding: 'utf8',
          env: { ...process.env, HARNESSPM_PROJECT_DIR: project },
          // A command that never ends fails its test.
          timeout: 20_000,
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
      mkdirSync(join(project, 'node_modules'));
      symlinkSync(PACKAGES, join(project, 'node_modules/@tastyle'), 'dir');
      mkdirSync(join(project, 'src'));
      write('package.json', '{ "type": "module" }');
      write(
        'tasty.config.mjs',
        "export default { setup: './src/setup.mjs', tokens: ['#primary'], recipes: ['card'] };\n",
      );
      write(
        'src/setup.mjs',
        "import { configure } from '@tastyle/core';\nconfigure({ tokens: { '#primary': '#7a4cff' }, recipes: { card: { padding: '4x' } } });\n",
      );
    });
    afterEach(() => rmSync(project, { recursive: true, force: true }));

    it('loads the setup that tasty.config names', () => {
      const { code, stdout } = run('config', '--json');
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
        "import { configure } from '@tastyle/core';\nconfigure({ tokens: { '#primary': '#7a4cff' } });\n",
      );
      const result = JSON.parse(run('config', '--json').stdout);

      expect(result.setup[0].configured).toBe('on import');
      expect(result.warnings).toEqual([]);
    });

    it('prints one token, and exits with 1 for an unknown one', () => {
      const known = run('config', 'tokens', '#primary');
      const unknown = run('config', 'tokens', '#brand');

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
        "import { configure } from '@tastyle/core';\nconsole.log('hello from the app');\nconfigure({ tokens: { '#primary': '#fff' } });\n",
      );
      const { stdout, stderr } = run('config', '--json');

      expect(JSON.parse(stdout).colorTokens).toEqual(['#primary']);
      expect(stderr).toContain('hello from the app');
    });

    it('ends when the setup leaves a timer running', () => {
      write(
        'src/setup.mjs',
        "import { configure } from '@tastyle/core';\nconfigure({ tokens: { '#primary': '#fff' } });\nsetInterval(() => {}, 1000);\n",
      );
      const { code, stdout } = run('config-sync');

      expect(code).toBe(1);
      expect(stdout).toContain('recipes: not defined at runtime: card');
    });

    it('exits with 0 when tasty.config matches, and 1 when it drifts', () => {
      const inSync = run('config-sync');
      write(
        'src/setup.mjs',
        "import { configure } from '@tastyle/core';\nconfigure({ tokens: { '#primary': '#fff', '#surface': '#eee' } });\n",
      );
      const drift = run('config-sync');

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
      const noConfig = run('config-sync', '--setup', './src/setup.mjs');
      write('tasty.config.mjs', "export default { tokens: ['#primary'] };\n");
      const noSetup = run('config-sync');

      expect(noConfig.code).toBe(2);
      expect(noConfig.stderr).toContain('No tasty.config in this package');
      expect(noSetup.code).toBe(2);
      expect(noSetup.stderr).toContain('No setup loaded');
    });

    it('sees the setup when tasty.config imports it too', () => {
      write(
        'tasty.config.mjs',
        "import './src/setup.mjs';\nexport default { setup: './src/setup.mjs', tokens: ['#primary'], recipes: ['card'] };\n",
      );
      const { code, stdout } = run('config-sync', '--json');
      const result = JSON.parse(stdout);

      expect(code).toBe(0);
      expect(result.setup[0].configured).toBe('on import');
      expect(result.inSync).toBe(true);
    });

    it('loads a setup that imports local files without extensions, as bundlers do', () => {
      write(
        'src/tokens.tasty.ts',
        "export const colorTokens: Record<string, string> = { '#primary': '#7a4cff' };\n",
      );
      write(
        'src/tasty-setup.ts',
        "import { configure } from '@tastyle/react';\nimport { colorTokens } from './tokens.tasty';\nconfigure({ tokens: colorTokens, recipes: { card: { padding: '4x' } } });\n",
      );
      write(
        'tasty.config.mjs',
        "export default { setup: './src/tasty-setup.ts', tokens: ['#primary'], recipes: ['card'] };\n",
      );
      const { code, stdout, stderr } = run('config-sync', '--json');

      expect(stderr).toBe('');
      expect(code).toBe(0);
      expect(JSON.parse(stdout).setup).toMatchObject([
        { module: './src/tasty-setup.ts', configured: 'on import' },
      ]);
    });

    it.each(['tsx', 'jsx'])('loads a .%s setup with components', (ext) => {
      symlinkSync(
        dirname(createRequire(import.meta.url).resolve('react/package.json')),
        join(project, 'node_modules/react'),
        'dir',
      );
      write('src/Mark.jsx', 'export const Mark = () => <b>new</b>;\n');
      write(
        `src/App.${ext}`,
        "import { configure } from '@tastyle/react';\nimport { Mark } from './Mark';\nconfigure({ tokens: { '#primary': '#7a4cff' }, recipes: { card: { padding: '4x' } } });\nexport const app = <Mark />;\n",
      );
      const setup = `./src/App.${ext}`;
      const { code, stdout, stderr } = run(
        'config-sync',
        '--setup',
        setup,
        '--json',
      );

      expect(stderr).toBe('');
      expect(code).toBe(0);
      expect(JSON.parse(stdout).setup).toMatchObject([
        { module: setup, configured: 'on import' },
      ]);
    });

    it('configures Tasty with a TypeScript default export', () => {
      write(
        'src/tokens.tasty.ts',
        "export const colorTokens: Record<string, string> = { '#primary': '#7a4cff' };\n",
      );
      write(
        'src/zero.config.ts',
        "import { colorTokens } from './tokens.tasty';\ntype Config = Record<string, unknown>;\nexport default { tokens: colorTokens, recipes: { card: { padding: '4x' } } } satisfies Config;\n",
      );
      const result = JSON.parse(
        run('config', '--setup', './src/zero.config.ts', '--json').stdout,
      );

      expect(result.setup).toMatchObject([
        { module: './src/zero.config.ts', configured: 'default export' },
      ]);
      expect(result.colorTokens).toEqual(['#primary']);
      expect(result.recipes).toEqual(['card']);
    });

    it('gives tasty:styles the same setup', () => {
      const result = JSON.parse(
        run('styles', '{"recipe":"card","fill":"#primary"}', '--json').stdout,
      );

      expect(result.setupFrom).toBe('tasty.config.mjs');
      expect(result.css).toContain('padding: 32px');
      expect(result.warnings).toEqual([]);
    });
  },
);

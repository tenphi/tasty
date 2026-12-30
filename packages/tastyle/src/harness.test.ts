/**
 * The agent harness in `harness/` and the `tastyle` command line in `bin/` it
 * runs: what `tastyle styles` renders and flags, the docs index, and the
 * manifest. The command's logic runs against the source, so these tests need
 * no build; the command line tests that render run only once @tastyle/core is
 * built, as in CI after `pnpm build`.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';

import {
  configChanged,
  configFingerprint,
  configSummary,
  findIssues,
  formatCss,
  parseCss,
  renderCss,
} from '../bin/render.mjs';

import { agentExamples } from '../../../scripts/agent-examples.mjs';

import { freshTasty } from '@tastyle/core/src/test/fresh-tasty';
import { DEFAULT_PROPERTIES } from '@tastyle/core/src/properties/defaults';

const ROOT = join(__dirname, '..');
/** The folder of the packages, each named after its package. */
const PACKAGES = join(ROOT, '..');
/** The folder of @tastyle/core. */
const TASTY = join(PACKAGES, 'core');
const HARNESS = join(ROOT, 'harness');
const TASTY_BIN = join(ROOT, 'bin/tasty.mjs');
const DOCS = join(ROOT, 'docs');

describe('tasty:styles rendering', () => {
  it('renders through computeStyles, with the configured units and recipes', async () => {
    const t = await freshTasty();
    t.configure({
      units: { x: 'var(--gap)' },
      recipes: { card: { radius: '1cr', fill: '#surface' } },
    });

    const { classNames, css } = renderCss(t, {
      recipe: 'card',
      padding: '2x',
    });

    expect(classNames.length).toBeGreaterThan(0);
    expect(css).toContain('padding: calc(2 * var(--gap))');
    expect(css).toContain('background-color: var(--surface-color)');
    // A bare renderStyles() would print the recipe as a declaration.
    expect(css).not.toContain('recipe:');
  });

  it('shows state keys as selectors and at-rules', async () => {
    const t = await freshTasty();
    t.configure({ states: { '@mobile': '@media(w < 768px)' } });

    const { css } = renderCss(t, {
      color: { _: '#text', hovered: '#accent', '@mobile': '#red' },
    });

    expect(css).toContain('[data-hovered]');
    expect(css).toContain('@media (width < 768px)');
  });
});

describe('tasty:styles config summary', () => {
  it('changes when a setup configures Tasty', async () => {
    const t = await freshTasty();
    const before = configSummary(t);

    t.configure({
      units: { x: 'var(--gap)' },
      states: { '@dark': '@root(schema=dark)' },
      tokens: { '#surface': '#fff' },
    });
    const after = configSummary(t);

    expect(configChanged(before, after)).toBe(true);
    expect(after.units.x).toBe('var(--gap)');
    expect(after.states).toContain('@dark');
    expect(after.tokens).toContain('#surface');
  });

  it('stays the same without configure()', async () => {
    const t = await freshTasty();
    expect(configChanged(configSummary(t), configSummary(t))).toBe(false);
  });

  it('tells a setup that sets only tokens from one that sets nothing', async () => {
    const t = await freshTasty();
    const before = configFingerprint(t);
    expect(configChanged(before, configFingerprint(t))).toBe(false);

    t.configure({ tokens: { '#surface': '#fff' } });

    expect(configChanged(before, configFingerprint(t))).toBe(true);
  });
});

describe('tasty:styles issues', () => {
  it('flags a recipe when no recipes are configured', async () => {
    const t = await freshTasty();
    const styles = { recipe: 'card / disabled', Title: { recipe: 'reset' } };
    const { css } = renderCss(t, styles);

    const issues = findIssues(t, styles, css);

    expect(issues).toHaveLength(3);
    expect(issues[0]).toContain('Recipe "card" was dropped');
    expect(issues.join('\n')).toContain('"reset"');
  });

  it('leaves unknown recipes to Tasty once some are configured', async () => {
    const t = await freshTasty();
    t.configure({ recipes: { card: { radius: '1cr' } } });
    const styles = { recipe: 'card pill' };

    expect(findIssues(t, styles, renderCss(t, styles).css)).toEqual([]);
  });

  it('flags a number whose unit is neither a Tasty nor a CSS unit', async () => {
    const t = await freshTasty();
    const styles = { width: '10foo', padding: '2x', margin: '1.5rem' };

    const issues = findIssues(t, styles, renderCss(t, styles).css);

    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain('"10foo" in width');
  });

  it('reads no unit in a string, a URL or a range of characters', async () => {
    const t = await freshTasty();
    const styles = {
      '@font-face': {
        Inter: { src: 'url(a.woff2)', unicodeRange: 'U+0000-00FF, U+02DA' },
      },
      content: '"2nd item"',
      gridAreas: '"1a 2b"',
      image: 'url(data:image/png;base64,iVBO/8B=)',
    };

    expect(findIssues(t, styles, renderCss(t, styles).css)).toEqual([]);
  });

  it.each(['T3', 'Bold', 't3 / Strong', 'default', 'unset'])(
    'accepts preset: %j as Tasty does',
    async (preset) => {
      const t = await freshTasty();
      t.configure({
        presets: { t3: { fontSize: '14px', lineHeight: 1, fontWeight: 400 } },
      });
      const styles = { preset };

      expect(findIssues(t, styles, renderCss(t, styles).css)).toEqual([]);
    },
  );

  it('checks preset names only when the config defines presets', async () => {
    const t = await freshTasty();
    const styles = {
      preset: { _: 't3', hovered: 'h9 / strong' },
      Label: { preset: 'h3' },
    };
    expect(findIssues(t, styles, renderCss(t, styles).css)).toEqual([]);

    const configured = await freshTasty();
    configured.configure({
      presets: {
        h3: { fontSize: '20px', lineHeight: '28px' },
        t3: { fontSize: '14px', lineHeight: '20px' },
      },
    });
    const issues = findIssues(
      configured,
      styles,
      renderCss(configured, styles).css,
    );

    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain('Preset "h9"');
  });

  it('flags missing colors and tokens once the config defines tokens', async () => {
    const t = await freshTasty();
    const styles = {
      fill: { _: '#surfce.5', hovered: '#surface+#surfce.1' },
      color: '#text',
      Label: { margin: '$gapp', padding: '2x' },
      Icon: { color: '#2XL', fill: '#2XM' },
    };
    expect(findIssues(t, styles, renderCss(t, styles).css)).toEqual([]);

    const configured = await freshTasty();
    configured.configure({
      units: { x: 'var(--gap)' },
      tokens: {
        '#surface': '#fff',
        '#text': '#000',
        '#2XL': '#eee',
        $gap: '8px',
      },
    });
    const issues = findIssues(
      configured,
      styles,
      renderCss(configured, styles).css,
    );

    expect(issues).toEqual([
      expect.stringContaining('Color "#surfce"'),
      expect.stringContaining('Token "$gapp"'),
      expect.stringContaining('Color "#2XM"'),
    ]);
  });

  it('accepts built-ins, declarations, replacements and fallbacks', async () => {
    const t = await freshTasty();
    t.configure({
      tokens: { '#surface': '#fff', $LineHeight: '20px' },
      replaceTokens: { $spacing: '2x' },
      properties: {
        '#registered': { inherits: true, initialValue: 'red' },
        '--registered-size': {
          syntax: '<length>',
          inherits: true,
          initialValue: '4px',
        },
      },
      globalStyles: { ':root': { '$global-size': '4px' } },
    });
    const styles = {
      ...Object.fromEntries(
        Object.keys(DEFAULT_PROPERTIES).map((token, index) => [
          `$builtin-${index}`,
          token,
        ]),
      ),
      '@property': {
        '#local-type': { inherits: true, initialValue: 'blue' },
      },
      '#local': '#surface',
      $localAlpha: 0.5,
      fill: '#local.$localAlpha',
      border: '1px solid #border',
      Title: { color: '#current', margin: '$gap', lineHeight: '$lineHeight' },
      Label: { color: '#clear', padding: '$spacing' },
      Hint: { color: '#white' },
      Icon: { color: '#registered', width: '$registered-size' },
      Note: { color: '(#optional, #abc)', margin: '($optional, 0)' },
      Body: { color: '#local-type', margin: '$global-size' },
    };

    expect(findIssues(t, styles, renderCss(t, styles).css)).toEqual([]);
  });

  it('knows the arguments and the variables of a function, only inside it', async () => {
    const t = await freshTasty();
    t.configure({ tokens: { $gap: '8px' } });
    const inside = {
      '@function': {
        $$shift: {
          args: { $value: { syntax: '<length>', default: '$gap' }, $by: true },
          $offset: '2px',
          $sum: '($by + $offset)',
          result: '($value + $sum)',
        },
        $$negative: { args: ['$size'], result: '(-1 * $size)' },
      },
      margin: '$$shift(1x, $gap) top, $$negative(1x) bottom',
    };
    expect(findIssues(t, inside, renderCss(t, inside).css)).toEqual([]);

    const outside = { ...inside, padding: '$value $offset', width: '$by' };
    expect(findIssues(t, outside, renderCss(t, outside).css)).toEqual([
      expect.stringContaining('Token "$by"'),
      expect.stringContaining('Token "$offset"'),
      expect.stringContaining('Token "$value"'),
    ]);

    const typo = {
      '@function': { $$half: { args: ['$size'], result: '($sise / 2)' } },
      margin: '$$half(1x)',
    };
    expect(findIssues(t, typo, renderCss(t, typo).css)).toEqual([
      expect.stringContaining('Token "$sise"'),
    ]);
  });

  it('ignores references inside strings and native CSS variable syntax', async () => {
    const t = await freshTasty();
    t.configure({ tokens: { $gap: '8px' } });
    const styles = {
      $label: '"escaped \\"quote $external"',
      // eslint-disable-next-line tasty/prefer-custom-property-syntax -- This case exercises native CSS.
      margin: 'var(--external)',
      padding: '$typo',
    };

    expect(findIssues(t, styles, renderCss(t, styles).css)).toEqual([
      expect.stringContaining('Token "$typo"'),
    ]);
  });
});

describe('tasty:styles CSS formatting', () => {
  it('prints one declaration per line and nests at-rules', () => {
    const css =
      '@media (width < 768px) { .a.a { padding: var(--gap); color: red; } }\n.a.a { background: url("x;{y}.png"); }';

    expect(formatCss(css)).toBe(
      [
        '@media (width < 768px) {',
        '  .a.a {',
        '    padding: var(--gap);',
        '    color: red;',
        '  }',
        '}',
        '',
        '.a.a {',
        '  background: url("x;{y}.png");',
        '}',
      ].join('\n'),
    );
  });

  it('keeps keyframe steps without a trailing semicolon', () => {
    const [keyframes] = parseCss(
      '@keyframes fade { 0% { opacity: 0 } 100% { opacity: 1 } }',
    );

    expect(keyframes).toMatchObject({
      prelude: '@keyframes fade',
      children: [
        { prelude: '0%', children: [{ property: 'opacity', value: '0' }] },
        { prelude: '100%', children: [{ property: 'opacity', value: '1' }] },
      ],
    });
  });
});

describe('harness files', () => {
  const pages = readdirSync(DOCS, { recursive: true })
    .filter((name) => name.endsWith('.md'))
    .map((name) => name.split(sep).join('/'));

  const plugin = JSON.parse(
    readFileSync(join(HARNESS, 'plugin.json'), 'utf8'),
  ) as {
    name: string;
    extensions: {
      'dev.harnesspm': {
        scripts: Record<
          string,
          { bin: string; args: string[]; description?: string; usage?: string }
        >;
      };
    };
  };

  it('runs every script as a command of the tastyle bin', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    expect(pkg.bin).toEqual({ tastyle: 'bin/tasty.mjs' });
    expect(pkg.files).toContain('bin');
    for (const [name, script] of Object.entries(
      plugin.extensions['dev.harnesspm'].scripts,
    )) {
      expect(script.bin).toBe('tastyle');
      expect(script.args).toEqual([name]);
      expect(existsSync(join(ROOT, 'bin', `${name}.mjs`))).toBe(true);
    }
  });

  it('gives every tool a usage, the line its --help prints', () => {
    // `harnesspm help <tool>` prints the manifest's usage without running the
    // script, so it must say what the script's own --help says.
    for (const script of Object.values(
      plugin.extensions['dev.harnesspm'].scripts,
    )) {
      if (script.description === undefined) continue;
      const help = execFileSync(
        process.execPath,
        [TASTY_BIN, ...script.args, '--help'],
        { encoding: 'utf8' },
      );
      expect(help.split('\n')[0]).toBe(
        `Usage: tastyle ${script.args.join(' ')} ${script.usage}`,
      );
    }
  });

  it('keeps the always-on rule short, since every consumer pays for it', () => {
    const rule = readFileSync(
      join(HARNESS, 'dev.harnesspm/rules/usage.md'),
      'utf8',
    );
    expect(Buffer.byteLength(rule)).toBeLessThanOrEqual(640);
    // Consumers patch these sections by heading.
    expect(rule).toMatch(/^## Writing styles$/m);
    expect(rule).toMatch(/^## Checking styles$/m);
  });

  it('keeps the task index local with one link per guide', () => {
    const index = readFileSync(join(DOCS, 'llms.txt'), 'utf8');
    const links = [...index.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]);

    expect(links.sort()).toEqual(
      pages.filter((page) => page.startsWith('agent/')).sort(),
    );
  });

  it('lists all the longer consumer pages in the reference catalog', () => {
    // Internals and positioning pages that agents in an app do not need.
    const notListed = new Set([
      'README.md',
      'adoption.md',
      'comparison.md',
      'injector.md',
      'pipeline.md',
      'runtime-benchmarks.md',
    ]);
    const reference = readFileSync(join(DOCS, 'agent/reference.md'), 'utf8');

    for (const page of pages) {
      if (page.startsWith('agent/')) continue;
      if (notListed.has(page)) {
        expect(reference, page).not.toContain(`(../${page})`);
      } else {
        expect(reference, page).toContain(`(../${page})`);
      }
    }
  });
});

const BUILD = join(TASTY, 'dist/index.js');
/** On CI, a missing build fails these tests instead of skipping them. */
const runBuilt = Boolean(process.env.CI) || existsSync(BUILD);

describe.runIf(runBuilt)('installed agent examples', () => {
  let app: string;
  const examples = (page: string): string[] => agentExamples(ROOT, page);
  const run = (...args: string[]) =>
    execFileSync(process.execPath, [TASTY_BIN, ...args], {
      cwd: app,
      encoding: 'utf8',
      env: { ...process.env, HARNESSPM_PROJECT_DIR: app },
    });

  beforeEach(() => {
    app = mkdtempSync(join(tmpdir(), 'tasty-docs-'));
    writeFileSync(
      join(app, 'package.json'),
      '{"private":true,"type":"module"}',
    );
    mkdirSync(join(app, 'node_modules'));
    symlinkSync(PACKAGES, join(app, 'node_modules/@tastyle'), 'junction');
  });
  afterEach(() => rmSync(app, { recursive: true, force: true }));

  it('builds the standalone stylesheet', () => {
    const [script] = examples('node.md');
    writeFileSync(join(app, 'build-css.mjs'), script);
    execFileSync(process.execPath, ['build-css.mjs'], { cwd: app });

    const css = readFileSync(join(app, 'receipt.css'), 'utf8');
    expect(css).toContain('@property');
    expect(css).toContain(':root { --accent-color:');
    expect(css).toContain('.receipt {');
    expect(css).toContain('padding: 16px');
    expect(css).toMatch(
      /\.receipt:where\(\[data-pending\]\)\s*\{[^}]*opacity: 0?\.6/,
    );
    expect(css).toContain('border: 1px solid var(--accent-color)');
    expect(css).toContain('border-radius: 6px');
  });

  it('loads the React setup from the app and the CLI', () => {
    const [setup, component, config] = examples('setup.md');
    mkdirSync(join(app, 'src'));
    writeFileSync(join(app, 'src/tasty-setup.mjs'), setup);
    writeFileSync(join(app, 'src/Receipt.mjs'), component);
    writeFileSync(join(app, 'tasty.config.mjs'), config);

    execFileSync(process.execPath, ['src/Receipt.mjs'], { cwd: app });
    expect(run('config-sync')).toContain('tokens: in sync');
  });

  it('keeps the shared design system in sync and resolves its names', () => {
    const [setup, config] = examples('system.md');
    mkdirSync(join(app, 'src'));
    writeFileSync(join(app, 'src/tasty-setup.mjs'), setup);
    writeFileSync(join(app, 'tasty.config.mjs'), config);

    const report = run('config-sync');
    for (const list of ['tokens', 'presets', 'recipes', 'states']) {
      expect(report).toContain(`${list}: in sync`);
    }

    // Only pass the JSON argument from the guide, never execute a shell fence.
    const [command] = agentExamples(ROOT, 'system.md', ['sh']);
    const styles = command.match(/^pnpm exec tastyle styles '(.+)'$/m)?.[1];
    if (!styles) throw new Error('Missing styles example in system.md');
    const { css, warnings } = JSON.parse(run('styles', styles, '--json'));
    expect(warnings).toEqual([]);
    expect(css).toContain('var(--accent-color)');
    expect(css).toContain('padding: var(--inset)');
    expect(css).toContain('var(--price-font-size');
    expect(css).toContain('@container (width >= 640px)');
  });

  it('changes only the inherited hover value', () => {
    const input =
      examples('override.md').join('\n') +
      `
      import { createElement } from 'react';
      import { renderToString } from 'react-dom/server';
      import { createServerStyleCollector, runWithCollector } from '@tastyle/react/ssr';

      for (const component of [Field, OrderField]) {
        const collector = createServerStyleCollector();
        runWithCollector(collector, () => renderToString(createElement(component)));
        console.log(JSON.stringify(collector.getCSS()));
      }
    `;
    const output = execFileSync(process.execPath, ['--input-type=module'], {
      input,
      cwd: join(PACKAGES, 'react'),
      encoding: 'utf8',
    });

    const [base, order] = output
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as string);
    expect(base).toContain('var(--ink-color) 8%');
    expect(order).toContain('var(--blue-color) 12%');
    // Compare selectors and declarations, ignoring the generated class names.
    const normalize = (css: string) => css.replace(/\.t\w+/g, '.field');
    expect(normalize(order)).toBe(
      normalize(base).replace('var(--ink-color) 8%', 'var(--blue-color) 12%'),
    );
  });
});

describe('tastyle command line', () => {
  // Run as a person runs it: without harnesspm's environment.
  const { HARNESSPM_PROJECT_DIR: _dir, ...env } = process.env;
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [TASTY_BIN, ...args], {
      encoding: 'utf8',
      env,
    });

  it('lists its commands with --help and without a command', () => {
    for (const args of [['--help'], []]) {
      const { status, stdout } = run(...args);

      expect(status).toBe(0);
      expect(stdout.split('\n')[0]).toBe('Usage: tastyle <command> [options]');
      for (const command of ['styles', 'config', 'config-sync']) {
        expect(stdout).toMatch(new RegExp(`^  ${command} +\\w`, 'm'));
      }
    }
  });

  it.each(['styles', 'config', 'config-sync', 'migrate'])(
    'prints how to use %s with -h',
    (command) => {
      const { status, stdout } = run(command, '-h');

      expect(status).toBe(0);
      expect(stdout).toContain(`Usage: tastyle ${command} `);
    },
  );

  it("prints the package's version", () => {
    const { status, stdout } = run('--version');

    expect(status).toBe(0);
    expect(stdout.trim()).toBe(versionOf(ROOT));
  });

  it('exits with 2 on an unknown command', () => {
    const unknown = run('style');

    expect(unknown.status).toBe(2);
    expect(unknown.stderr).toContain('tastyle: unknown command "style"');
  });

  it('names another command the way the caller runs it', () => {
    const direct = run('config', '--search', 'x');
    const tool = spawnSync(
      process.execPath,
      [TASTY_BIN, 'config', '--search', 'x'],
      {
        encoding: 'utf8',
        env: { ...process.env, HARNESSPM_PROJECT_DIR: ROOT },
      },
    );

    expect(direct.stderr).toContain('tastyle config tokens --search');
    expect(tool.stderr).toContain('tasty:config tokens --search');
  });

  it('starts through its #! line, as npm links it', () => {
    const help = execFileSync(TASTY_BIN, ['--help'], { encoding: 'utf8' });

    expect(help).toContain('Usage: tastyle <command> [options]');
  });
});

describe.runIf(runBuilt)('tastyle styles (needs pnpm build)', () => {
  const script = TASTY_BIN;
  const fixtures = join(__dirname, 'harness-fixtures');
  const run = (...args: string[]) =>
    execFileSync(process.execPath, [script, 'styles', ...args], {
      cwd: fixtures,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, HARNESSPM_PROJECT_DIR: fixtures },
    });

  it('loads a setup module that calls configure() on import', () => {
    const out = run(
      '{"padding":{"_":"2x","@mobile":"1x"}}',
      '--setup',
      './setup.mjs',
    );

    expect(out).toContain('setup ./setup.mjs');
    expect(out).toContain('padding: calc(2 * var(--gap));');
    expect(out).toContain('@media (width < 768px) {');
    expect(out).not.toContain('Warnings:');
  });

  it('passes a default-exported config to configure()', () => {
    const result = JSON.parse(
      run('{"recipe":"pill"}', '--setup', './tasty-zero.config.mjs', '--json'),
    );

    expect(result.setup).toMatchObject([
      { module: './tasty-zero.config.mjs', configured: 'default export' },
    ]);
    expect(result.css).toContain('border-radius: 9999rem');
    expect(result.warnings).toEqual([]);
  });

  it('reports missing token references alongside the rendered CSS in JSON', () => {
    const result = JSON.parse(
      run(
        '{"fill":"#surfce","color":"#surface","margin":"$gapp"}',
        '--setup',
        './tasty-zero.config.mjs',
        '--json',
      ),
    );

    expect(result.css).toContain('background-color: var(--surfce-color)');
    expect(result.warnings).toEqual([
      expect.stringContaining('Color "#surfce"'),
      expect.stringContaining('Token "$gapp"'),
    ]);
  });

  it('shows the state map that a warning is about', () => {
    const { warnings } = JSON.parse(
      run(
        '{"padding":{"":"1x","hovered":"2x"}}',
        '--setup',
        './setup.mjs',
        '--json',
      ),
    );

    expect(warnings).toEqual([
      expect.stringMatching(/first such style: \{ '': '1x', hovered: '2x' \}$/),
    ]);
  });

  it('warns without a setup and names the files that configure Tasty', () => {
    const out = run('{"padding":"2x"}');

    expect(out).toContain('padding: 16px;');
    expect(out).toContain('No --setup');
    expect(out).toContain('setup.mjs');
  });

  it('refuses the lint-only tasty.config file', () => {
    expect(() =>
      run('{"padding":"2x"}', '--setup', './tasty.config.ts'),
    ).toThrow(/only lists names/);
  });

  describe('with a second copy of Tasty, as in a monorepo', () => {
    // An app folder whose own @tastyle/core is a copy of this build under
    // another version, and a UI library package that configures that copy.
    let app: string;
    const runIn = (cwd: string, ...args: string[]) =>
      JSON.parse(
        execFileSync(process.execPath, [script, 'styles', ...args, '--json'], {
          cwd,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env, HARNESSPM_PROJECT_DIR: cwd },
        }),
      );

    beforeAll(() => {
      app = realpathSync(mkdtempSync(join(tmpdir(), 'tasty-styles-')));
      const copy = join(app, 'node_modules/@tastyle/core');
      cpSync(join(TASTY, 'dist'), join(copy, 'dist'), { recursive: true });
      const manifest = JSON.parse(
        readFileSync(join(TASTY, 'package.json'), 'utf8'),
      );
      writeFileSync(
        join(copy, 'package.json'),
        JSON.stringify({ ...manifest, version: '0.0.0-copy' }),
      );
      writeFileSync(
        join(app, 'app-setup.mjs'),
        "import { configure } from '@tastyle/core';\nconfigure({ units: { cw: '12px' } });\n",
      );
      mkdirSync(join(app, 'node_modules/@acme/ui'), { recursive: true });
      writeFileSync(
        join(app, 'node_modules/@acme/ui/package.json'),
        JSON.stringify({ name: '@acme/ui', type: 'module' }),
      );
      writeFileSync(
        join(app, 'node_modules/@acme/ui/setup.mjs'),
        "import { configure } from '@tastyle/core';\nconfigure({ states: { '@wide': '@media(w >= 1600px)' } });\n",
      );
      writeFileSync(join(app, 'nothing.mjs'), 'export const x = 1;\n');
    });

    afterAll(() => rmSync(app, { recursive: true, force: true }));

    it("renders with the copy the app's setup configures", () => {
      const result = runIn(
        app,
        '{"padding":"2cw"}',
        '--setup',
        './app-setup.mjs',
      );

      expect(result.tasty.version).toBe('0.0.0-copy');
      expect(result.setup[0].tasty).toEqual([
        { version: '0.0.0-copy', path: 'node_modules/@tastyle/core' },
      ]);
      expect(result.css).toContain('padding: 24px');
      expect(result.warnings).toEqual([]);
    });

    it('resolves a package path in --setup from the current folder', () => {
      const result = runIn(
        app,
        '{"color":{"_":"#a","@wide":"#b"}}',
        '--setup',
        '@acme/ui/setup.mjs',
        '--setup',
        './app-setup.mjs',
      );

      expect(result.config.states).toContain('@wide');
      expect(result.config.units.cw).toBe('12px');
      expect(result.warnings).toEqual([]);
    });

    it('warns when the setups configure two copies, and names both', () => {
      const result = runIn(
        app,
        '{"padding":"2cw"}',
        '--setup',
        join(__dirname, 'harness-fixtures/setup.mjs'),
        '--setup',
        './app-setup.mjs',
      );
      const warning = result.warnings.find((w: string) =>
        w.includes('2 copies of @tastyle/core'),
      );

      expect(warning).toContain('0.0.0-copy (node_modules/@tastyle/core)');
      expect(warning).toContain(versionOf(TASTY));
      expect(warning).toContain('make every package use one version');
      // The app's own copy wins: it is the one the app's code imports.
      expect(result.tasty.version).toBe('0.0.0-copy');
    });

    it('runs from a workspace package without harnesspm', () => {
      // A workspace in the app folder: a root tasty.config names the setup,
      // and the package below it has none, as in a monorepo.
      const workspace = join(app, 'workspace');
      const pkg = join(workspace, 'packages/web');
      mkdirSync(join(workspace, '.git'), { recursive: true });
      mkdirSync(pkg, { recursive: true });
      writeFileSync(
        join(workspace, 'tasty.config.mjs'),
        "export default { setup: '@acme/ui/setup.mjs' };\n",
      );
      writeFileSync(
        join(workspace, 'package.json'),
        '{"name":"workspace","private":true}\n',
      );
      writeFileSync(join(pkg, 'package.json'), '{"name":"web"}\n');
      const { HARNESSPM_PROJECT_DIR: _dir, ...env } = process.env;
      const result = JSON.parse(
        execFileSync(
          process.execPath,
          [script, 'styles', '{"color":{"_":"#a","@wide":"#b"}}', '--json'],
          {
            cwd: pkg,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
            env,
          },
        ),
      );

      expect(result.setup[0].module).toBe('@acme/ui/setup.mjs');
      expect(result.config.states).toContain('@wide');
      expect(result.tasty.version).toBe('0.0.0-copy');
      expect(result.warnings).toEqual([]);
    });

    it('warns about a setup that changes no config', () => {
      const result = runIn(app, '{"padding":"2x"}', '--setup', './nothing.mjs');

      expect(result.setup[0].configured).toBe('nothing');
      expect(result.warnings.join('\n')).toContain(
        '--setup ./nothing.mjs changed no Tasty config this tool can see',
      );
    });
  });
});

function versionOf(folder: string): string {
  return JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).version;
}

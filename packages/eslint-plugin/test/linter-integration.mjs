import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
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
import { fileURLToPath, pathToFileURL } from 'node:url';
import { recommended, strict } from '../dist/index.js';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../', import.meta.url));
const pluginPath = join(root, 'dist/index.js');

// The published types stand alone: consumers don't have the packages that the
// rules' own types come from.
for (const file of readdirSync(join(root, 'dist'), { recursive: true })) {
  if (!file.endsWith('.d.ts')) continue;
  const types = readFileSync(join(root, 'dist', file), 'utf8');
  assert.doesNotMatch(types, /\b(?:from|import)\s*\(?["'][^."']/, file);
}
// A CommonJS config can load the plugin, by its name.
assert.equal(
  require('@tastyle/eslint-plugin').default.meta.name,
  '@tastyle/eslint-plugin',
);
const rules = Object.fromEntries(
  [
    'known-property',
    'no-important',
    'require-default-state',
    'prefer-shorthand-property',
  ].map((name) => [`tasty/${name}`, 'error']),
);
const config = readFileSync(
  new URL('./fixtures/style-functions/tasty.config.json', import.meta.url),
  'utf8',
);
const imports = `import { defineComponent as component, resolveComponentStyles, mergeStyles } from '@my-org/styling';\n`;
const valid =
  imports +
  `
component('Card', { as: 'section', styles: { fill: '#surface' } });
resolveComponentStyles('Card', { fill: { _: '#surface', hovered: '#active' } });
mergeStyles(base, { fill: { hovered: '#active' } });
function render(component) {
  component('Card', { styles: { paddding: '1x', color: 'red !important' } });
}
import { defineComponent } from 'unrelated';
defineComponent('Card', { styles: { paddding: '1x', color: 'red !important' } });
`;
const invalid =
  imports +
  `
component('Card', {
  styles: {
    paddding: '1x',
    color: '#text !important',
    backgroundColor: '#surface',
    Label: { paddding: '2x' },
  } satisfies Styles,
  variants: { Active: { paddding: '3x' } },
});
resolveComponentStyles('Card', { fill: { hovered: '#active' } });
mergeStyles(base, { backgroundColor: '#active', fill: { hovered: '#active' } });
`;
const expected = [
  'known-property',
  'known-property',
  'known-property',
  'no-important',
  'prefer-shorthand-property',
  'prefer-shorthand-property',
  'require-default-state',
].sort();
const expectedFixed = invalid
  .replace(' !important', '')
  .replace("backgroundColor: '#surface'", "fill: '#surface'");

const presetValid =
  imports +
  `
component('Card', {
  styles: { Label: { fill: '#clear' } satisfies Styles },
  variants: {
    Active: {
      '@active': ':hover',
      fill: { _: '#clear', '@active': '#white' },
      'Label': ({ fill: { _: '#clear', '@active': '#white', '@own(:focus)': '#black' } } as Styles),
    },
  },
});
`;

const linters = [
  {
    name: 'ESLint',
    bin: join(dirname(require.resolve('eslint/package.json')), 'bin/eslint.js'),
    configName: 'eslint.config.mjs',
    config: (
      rules,
      settings = {},
    ) => `import tasty from ${JSON.stringify(pathToFileURL(pluginPath).href)};
import parser from ${JSON.stringify(pathToFileURL(require.resolve('@typescript-eslint/parser')).href)};
export default [{ files: ['**/*.{ts,tsx}'], languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } }, plugins: { tasty }, settings: ${JSON.stringify(settings)}, rules: ${JSON.stringify(rules)} }];`,
    diagnostics: (result) =>
      result.flatMap((file) =>
        file.messages.map((message) => message.ruleId?.replace('tasty/', '')),
      ),
    fix: '--fix',
  },
  {
    name: 'oxlint',
    bin: join(dirname(require.resolve('oxlint/package.json')), 'bin/oxlint'),
    configName: '.oxlintrc.json',
    config: (rules, settings = {}) =>
      JSON.stringify({
        categories: { correctness: 'off' },
        jsPlugins: [{ name: 'tasty', specifier: pluginPath }],
        rules,
        settings,
      }),
    diagnostics: (result) =>
      result.diagnostics.map((diagnostic) =>
        diagnostic.code.replace(/^tasty[(/]/, '').replace(/\)$/, ''),
      ),
    fix: '--fix-suggestions',
  },
];

for (const linter of linters) {
  const dir = mkdtempSync(join(tmpdir(), 'tasty-linter-integration-'));
  try {
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
    writeFileSync(join(dir, 'tasty.config.json'), config);
    writeFileSync(join(dir, linter.configName), linter.config(rules));
    writeFileSync(join(dir, 'valid.ts'), valid);
    writeFileSync(join(dir, 'invalid.ts'), invalid);

    function run(file, extra = []) {
      const result = spawnSync(
        process.execPath,
        [
          linter.bin,
          '--config',
          join(dir, linter.configName),
          '--format',
          'json',
          ...extra,
          file,
        ],
        { cwd: dir, encoding: 'utf8', timeout: 30_000 },
      );
      assert.ifError(result.error);
      assert.ok(
        result.status === 0 || result.status === 1,
        result.stderr || result.stdout,
      );
      return {
        status: result.status,
        rules: linter.diagnostics(JSON.parse(result.stdout)).sort(),
      };
    }

    assert.deepEqual(
      run('valid.ts'),
      { status: 0, rules: [] },
      `${linter.name}: valid styles and unrelated calls`,
    );
    assert.deepEqual(
      run('invalid.ts'),
      { status: 1, rules: expected },
      `${linter.name}: custom call diagnostics`,
    );
    const fixed = run('invalid.ts', [linter.fix]);
    assert.equal(
      readFileSync(join(dir, 'invalid.ts'), 'utf8'),
      expectedFixed,
      `${linter.name}: fixes preserve partial overrides`,
    );
    assert.deepEqual(fixed, {
      status: 1,
      rules: [
        'known-property',
        'known-property',
        'known-property',
        'prefer-shorthand-property',
        'require-default-state',
      ].sort(),
    });

    writeFileSync(join(dir, 'presets-valid.ts'), presetValid);
    writeFileSync(
      join(dir, 'presets-invalid.ts'),
      presetValid.replace("fill: '#clear'", "paddding: '1x'"),
    );
    for (const [name, preset] of Object.entries({ recommended, strict })) {
      writeFileSync(join(dir, linter.configName), linter.config(preset));
      const composition = `import { mergeStyles, type Styles } from '@tastyle/react';
const finalStyles: Styles = { ...outerStyles, ...styles };
const wrappedStyles = ({ ...outerStyles, ...styles } as Styles)!;
const inlineStyles: CSSProperties = { ...outerStyles, ...styles };
const mergedStyles: Styles = mergeStyles(outerStyles, styles);
`;
      writeFileSync(join(dir, 'composition.ts'), composition);
      assert.deepEqual(
        run('composition.ts'),
        { status: 0, rules: ['no-style-spread', 'no-style-spread'] },
        `${linter.name}: ${name} reports style composition once per object`,
      );
      assert.deepEqual(
        run('composition.ts', [linter.fix]),
        { status: 0, rules: ['no-style-spread', 'no-style-spread'] },
        `${linter.name}: ${name} keeps composition guidance report-only`,
      );
      assert.equal(
        readFileSync(join(dir, 'composition.ts'), 'utf8'),
        composition,
      );
      assert.deepEqual(
        run('presets-valid.ts'),
        { status: 0, rules: [] },
        `${linter.name}: ${name} accepts wrapped sub-elements and variant aliases`,
      );
      assert.deepEqual(
        run('presets-invalid.ts'),
        { status: 0, rules: ['known-property'] },
        `${linter.name}: ${name} still validates wrapped sub-elements`,
      );
      const selectors =
        imports +
        `
component('Content', { styles: {
  ResponsiveWidth: {
    $: 'img:not([width]), :where(picture), video:not([width]), canvas:not([width]), svg:not([width]), iframe:not([width])',
    inlineSize: 'max 100%',
  },
  ResponsiveHeight: {
    $: 'img:not([height]), :where(picture), video:not([height]), canvas:not([height]), svg:not([height])',
    blockSize: 'auto',
  },
} });
`;
      writeFileSync(join(dir, 'selector-states.ts'), selectors);
      assert.deepEqual(
        run('selector-states.ts'),
        { status: 0, rules: ['no-state-in-selector', 'no-state-in-selector'] },
        `${linter.name}: ${name} reports stateful selectors as warnings`,
      );
      assert.deepEqual(
        run('selector-states.ts', [linter.fix]),
        { status: 0, rules: ['no-state-in-selector', 'no-state-in-selector'] },
        `${linter.name}: ${name} keeps stateful selectors report-only`,
      );
      assert.equal(
        readFileSync(join(dir, 'selector-states.ts'), 'utf8'),
        selectors,
      );
      assert.equal(
        run('selector-states.ts', ['--max-warnings', '0']).status,
        1,
        `${linter.name}: ${name} can fail CI on selector warnings`,
      );
      writeFileSync(
        join(dir, 'structural-selectors.ts'),
        imports +
          `
component('Content', { styles: {
  Media: { $: ':is(img, :where(picture))', inlineSize: 'max 100%' },
  Link: { $: 'a', color: { _: '#white', '@own(:hover)': '#black' } },
  Before: { $: '&::before', content: '""' },
} });
`,
      );
      assert.deepEqual(
        run('structural-selectors.ts'),
        { status: 0, rules: [] },
        `${linter.name}: ${name} accepts structural groups, pseudo-elements, and own states`,
      );
    }
    // Consumer values must have the same diagnostics through both AST adapters.
    writeFileSync(
      join(dir, 'tasty.config.json'),
      readFileSync(
        new URL('./fixtures/style-values/tasty.config.json', import.meta.url),
        'utf8',
      ),
    );
    const valueRules = Object.fromEntries(
      [
        'no-raw-color-values',
        'valid-color-token',
        'valid-custom-property',
        'valid-custom-unit',
        'consistent-token-usage',
        'no-raw-motion-duration',
      ].map((name) => [`tasty/${name}`, 'error']),
    );
    writeFileSync(join(dir, linter.configName), linter.config(valueRules));
    writeFileSync(
      join(dir, 'values-valid.tsx'),
      `
import { Box } from '@my/ds';
import { FocusScope } from 'react-aria';
<Box fill="#surface" gap="1x" animationDuration="$duration" />;
<svg fill="none" stroke="currentColor" gap="17px" />;
<svg><clipPath><path fill="#fff" /></clipPath></svg>;
<Box content={'"17px #missing $missing red"'} />;
<FocusScope fill="red" gap="17px" />;
<NumberInput prefix="$" suffix="$ " />;
`,
    );
    writeFileSync(
      join(dir, 'values-invalid.tsx'),
      `
import { Box } from '@my/ds';
<Box fill="red" gap="17px" />;
<Box fill="#missing" gap="$missing" />;
<Box padding="min(2unknownunit, 1x)" />;
<Box gap={17} animationDuration="200ms" />;
<Box styles={{ Deep: { Deeper: { fill: 'red', padding: '17px' } } }} />;
<svg stroke="red" />;
`,
    );
    assert.deepEqual(run('values-valid.tsx'), { status: 0, rules: [] });
    assert.deepEqual(
      run('values-invalid.tsx'),
      {
        status: 1,
        rules: [
          'no-raw-color-values',
          'no-raw-color-values',
          'no-raw-color-values',
          'consistent-token-usage',
          'consistent-token-usage',
          'consistent-token-usage',
          'valid-color-token',
          'valid-custom-property',
          'valid-custom-unit',
          'no-raw-motion-duration',
        ].sort(),
      },
      `${linter.name}: JSX literals, numeric pixels, expressions, nested styles and SVG color attributes`,
    );

    const rewriteRules = Object.fromEntries(
      ['no-important', 'prefer-auto-calc', 'prefer-custom-property-syntax'].map(
        (name) => [`tasty/${name}`, 'error'],
      ),
    );
    writeFileSync(join(dir, linter.configName), linter.config(rewriteRules));
    const rewrites = `import { Box } from '@my/ds';
<Box gap={'var(--gap)'} width={'calc(100% - 1x)'} fill="#surface !important" />;
<Box content={'"var(--gap) !important transparent"'} />;
`;
    writeFileSync(join(dir, 'rewrites.tsx'), rewrites);
    assert.deepEqual(run('rewrites.tsx', [linter.fix]), {
      status: 0,
      rules: [],
    });
    assert.equal(
      readFileSync(join(dir, 'rewrites.tsx'), 'utf8'),
      rewrites
        .replace("{'var(--gap)'}", "{'$gap'}")
        .replace("{'calc(100% - 1x)'}", "{'(100% - 1x)'}")
        .replace('#surface !important', '#surface'),
      `${linter.name}: JSX rewrites preserve syntax and quoted content`,
    );
    const propUsage = `import { tasty } from '@tastyle/react';
import { Box } from '@my/ds';
const Local = tasty({ styles: { fill: '#surface' } });
const Alias = Local;
<Local style={inlineStyle} className="external" styles={overrides} />;
<Alias {...({ style: inlineStyle, className: 'external', styles: overrides } as Props)} />;
<Box tokens={{ $size: size }} mods={{ compact }} data-element="Body" />;
<div style={inlineStyle} className="external" />;
`;
    for (const [name, preset] of Object.entries({ recommended, strict })) {
      writeFileSync(join(dir, linter.configName), linter.config(preset));
      writeFileSync(join(dir, 'prop-usage.tsx'), propUsage);
      const expectedProps = {
        status: 0,
        rules: [
          'no-style-prop',
          'no-style-prop',
          'no-classname-prop',
          'no-classname-prop',
          'no-styles-prop',
          'no-styles-prop',
        ].sort(),
      };
      assert.deepEqual(
        run('prop-usage.tsx'),
        expectedProps,
        `${linter.name}: ${name} warns about all three props and inline spreads`,
      );
      assert.deepEqual(
        run('prop-usage.tsx', [linter.fix]),
        expectedProps,
        `${linter.name}: ${name} keeps prop migrations report-only`,
      );
      assert.equal(
        readFileSync(join(dir, 'prop-usage.tsx'), 'utf8'),
        propUsage,
      );
      assert.equal(
        run('prop-usage.tsx', ['--max-warnings', '0']).status,
        1,
        `${linter.name}: ${name} can enforce prop warnings in CI`,
      );
      const propExceptions = `import { tasty } from '@tastyle/react';
const Local = tasty({});
const positioned = (
  // eslint-disable-next-line tasty/no-style-prop -- positioning library owns inline styles
  <Local style={positioningStyles} />
);
const libraryElement = <>
  {/* eslint-disable-next-line tasty/no-classname-prop -- library stylesheet requires this class */}
  <Local className={libraryClassName} />
</>;
const adapted = (
  // eslint-disable-next-line tasty/no-styles-prop -- adapter needs instance overrides
  <Local styles={adapterOverrides} />
);
<Local {...{
  // eslint-disable-next-line tasty/no-style-prop -- library styles in a spread
  style: positioningStyles,
  // eslint-disable-next-line tasty/no-classname-prop -- library classes in a spread
  className: libraryClassName,
  // eslint-disable-next-line tasty/no-styles-prop -- adapter overrides in a spread
  styles: adapterOverrides,
}} />;
<Local style={inlineStyle} className="external" styles={overrides} />;
// A component passes on the styles props it received; other values warn.
function TextField({ inputBoxStyles, extra }) {
  return <>
    <Local styles={inputBoxStyles} />
    <Local styles={extra} />
  </>;
}
const Card = (props) => <Local styles={props.styles} />;
`;
      writeFileSync(join(dir, 'prop-exceptions.tsx'), propExceptions);
      const expectedExceptions = {
        status: 0,
        rules: [
          'no-style-prop',
          'no-classname-prop',
          'no-styles-prop',
          'no-styles-prop',
        ].sort(),
      };
      assert.deepEqual(
        run('prop-exceptions.tsx'),
        expectedExceptions,
        `${linter.name}: ${name} local exceptions leave subsequent warnings visible`,
      );
      assert.deepEqual(
        run('prop-exceptions.tsx', [linter.fix]),
        expectedExceptions,
        `${linter.name}: ${name} keeps acknowledged exceptions intact`,
      );
      assert.equal(
        readFileSync(join(dir, 'prop-exceptions.tsx'), 'utf8'),
        propExceptions,
      );
    }
    cpSync(new URL('./fixtures/type-aware/', import.meta.url), dir, {
      recursive: true,
    });
    const typedRules = {
      'tasty/valid-value': 'error',
      'tasty/consistent-token-usage': 'error',
      'tasty/no-raw-color-values': 'error',
    };
    writeFileSync(
      join(dir, 'typed.tsx'),
      `import { TabDropIndicator, Box, Item, RetypedBox } from './components';
import * as UI from './components';
<TabDropIndicator position="after" marker="17px" />;
<Item marker="17px" gap="17px" />;
<UI.TabDropIndicator position="before" />;
<Box position="after" fill="red" />;
<RetypedBox gap="17px" />;
<Unknown position="after" />;
const styles: Styles = { position: 'after' };
`,
    );
    writeFileSync(join(dir, linter.configName), linter.config(typedRules));
    // `fill="red"` is a valid color, so only no-raw-color-values reports it.
    assert.deepEqual(
      run('typed.tsx'),
      {
        status: 1,
        rules: [
          ...Array(5).fill('valid-value'),
          ...Array(4).fill('consistent-token-usage'),
          'no-raw-color-values',
        ].sort(),
      },
      `${linter.name}: type analysis is disabled by default`,
    );
    // TypeScript 7 runs beside typescript, which typescript-eslint needs.
    for (const typeAwareJSX of [
      true,
      { project: './tsconfig.json' },
      { typescript: 'typescript-7' },
    ]) {
      writeFileSync(
        join(dir, linter.configName),
        linter.config(typedRules, { tasty: { typeAwareJSX } }),
      );
      assert.deepEqual(
        run('typed.tsx'),
        {
          status: 1,
          rules: [
            ...Array(3).fill('valid-value'),
            ...Array(2).fill('consistent-token-usage'),
            'no-raw-color-values',
          ].sort(),
        },
        `${linter.name}: own TypeScript program excludes collisions and keeps style errors`,
      );
      writeFileSync(
        join(dir, 'typed-second.tsx'),
        `import { TabDropIndicator, Box } from './components';
<TabDropIndicator position="before" />; <Box gap="17px" />;`,
      );
      assert.deepEqual(
        run('typed.tsx', ['typed-second.tsx']),
        {
          status: 1,
          rules: [
            ...Array(3).fill('valid-value'),
            ...Array(3).fill('consistent-token-usage'),
            'no-raw-color-values',
          ].sort(),
        },
        `${linter.name}: multiple files share the project without sharing attribute offsets`,
      );
    }
    writeFileSync(
      join(dir, 'merge-helper.ts'),
      `import { mergeStyleLayers } from './utils/styles';
mergeStyleLayers(styles, input ? { Input: { paddding: '1x' } } : null);
`,
    );
    writeFileSync(join(dir, linter.configName), linter.config(rules));
    assert.deepEqual(
      run('merge-helper.ts'),
      { status: 0, rules: [] },
      `${linter.name}: project merge helpers are opaque by default`,
    );
    writeFileSync(
      join(dir, linter.configName),
      linter.config(rules, { tasty: { mergeFunctions: ['mergeStyleLayers'] } }),
    );
    assert.deepEqual(
      run('merge-helper.ts'),
      { status: 1, rules: ['known-property'] },
      `${linter.name}: mergeFunctions lints the helper's object arguments`,
    );
    writeFileSync(
      join(dir, 'inline-style.tsx'),
      `import { tasty } from '@tastyle/react';
const Box = tasty({});
<Box style={value} />;
<Other style={value} />;
<div style={value} />;
`,
    );
    for (const [elements, count] of [
      [undefined, 1],
      ['components', 2],
      ['all', 3],
    ]) {
      writeFileSync(
        join(dir, linter.configName),
        linter.config({
          'tasty/no-style-prop': elements ? ['warn', { elements }] : 'warn',
        }),
      );
      assert.deepEqual(
        run('inline-style.tsx'),
        { status: 0, rules: Array(count).fill('no-style-prop') },
        `${linter.name}: no-style-prop elements ${elements ?? 'default'}`,
      );
    }
    writeFileSync(
      join(dir, 'tasty.config.json'),
      JSON.stringify({
        protectedComponents: [
          {
            source: '@my-org/ui',
            exclude: ['Text', 'Button.Group'],
            allowedStyleProps: ['position', 'dimension'],
          },
        ],
      }),
    );
    writeFileSync(join(dir, 'ui.ts'), `export { Button } from '@my-org/ui';\n`);
    writeFileSync(
      join(dir, 'protected.tsx'),
      `import { tasty } from '@tastyle/react';
import { Button, Text } from '@my-org/ui';
import { Button as Reexported } from './ui';
<Button width="100%" styles={{ gridArea: 'actions' }} type="primary" />;
<Button fill="#danger" styles={{ fill: '#danger' }} />;
<Reexported inputStyles={{}} />;
<Text color="#text" />;
<Button.Group gap="1x" />;
<Button.Split gap="1x" />;
tasty(Button, { variants: {} });
`,
    );
    writeFileSync(
      join(dir, linter.configName),
      linter.config({ 'tasty/no-protected-restyle': 'warn' }),
    );
    assert.deepEqual(
      run('protected.tsx'),
      { status: 0, rules: Array(5).fill('no-protected-restyle') },
      `${linter.name}: no-protected-restyle follows protectedComponents`,
    );
    // The rules of one file share its config. In one run over many files, each
    // file still has the config of its own folder.
    for (const [folder, state] of [
      ['.', '@a'],
      ['nested', '@b'],
    ]) {
      const path = join(dir, 'configs', folder);
      mkdirSync(path, { recursive: true });
      writeFileSync(
        join(path, 'tasty.config.json'),
        JSON.stringify({ states: [state] }),
      );
      for (const name of ['first.ts', 'second.ts', 'third.ts']) {
        writeFileSync(
          join(path, name),
          `import { tasty } from '@tastyle/react';
tasty({ styles: { fill: { _: '#white', '@a': '#dark', '@b': '#black' } } });
`,
        );
      }
    }
    writeFileSync(join(dir, 'configs/package.json'), '{}');
    writeFileSync(join(dir, linter.configName), linter.config(recommended));
    assert.deepEqual(
      run('configs'),
      { status: 1, rules: Array(3).fill('valid-state-key') },
      `${linter.name}: each file has the config of its own folder`,
    );
    // A config that needs a newer plugin fails the run with a message naming it;
    // an unknown key is a warning on stderr.
    writeFileSync(
      join(dir, 'tasty.config.json'),
      JSON.stringify({ requires: '>=99.0.0' }),
    );
    writeFileSync(
      join(dir, linter.configName),
      linter.config({ 'tasty/known-property': 'error' }),
    );
    const outdated = spawnSync(
      process.execPath,
      // An explicit format: on CI oxlint defaults to GitHub annotations, which
      // leave the error text out.
      [
        linter.bin,
        '--config',
        join(dir, linter.configName),
        '--format',
        'json',
        'valid.ts',
      ],
      { cwd: dir, encoding: 'utf8', timeout: 30_000 },
    );
    assert.notEqual(outdated.status, 0, `${linter.name}: requires fails the run`);
    assert.match(
      outdated.stdout + outdated.stderr,
      /tasty\.config\.json requires @tastyle\/eslint-plugin >=99\.0\.0, but \d+\.\d+\.\d+\S* is installed/,
      `${linter.name}: requires names the config, range and version`,
    );
    writeFileSync(
      join(dir, 'tasty.config.json'),
      JSON.stringify({ protectedComponent: [] }),
    );
    writeFileSync(
      join(dir, 'tasty-3.ts'),
      `import { tasty } from '@tenphi/tasty'; tasty({ styles: { paddding: '1x' } });`,
    );
    const unknown = spawnSync(
      process.execPath,
      [
        linter.bin,
        '--config',
        join(dir, linter.configName),
        '--format',
        'json',
        'valid.ts',
        'tasty-3.ts',
      ],
      { cwd: dir, encoding: 'utf8', timeout: 30_000 },
    );
    assert.equal(unknown.status, 0, `${linter.name}: unknown keys only warn`);
    assert.match(
      unknown.stderr + unknown.stdout,
      /ignoring unknown key 'protectedComponent'/,
      `${linter.name}: unknown keys are listed`,
    );
    assert.match(
      unknown.stderr + unknown.stdout,
      /'@tenphi\/tasty' is Tasty 3/,
      `${linter.name}: files that import from Tasty 3 are not skipped quietly`,
    );
    console.log(
      `${linter.name}: custom calls, import boundaries, diagnostics, fixes, full presets, JSX value policies, component prop guidance, and the config contract passed`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// tasty-lint:check runs the Tasty rules as the project's own lint config sets
// them, so it reports what each linter reports in the same project: the
// Oxlint fixture, and the same project linted with ESLint.
{
  const fixture = new URL('./fixtures/harness/oxlint/', import.meta.url);
  const check = join(root, 'harness/dev.harnesspm/scripts/check.mjs');
  const files = ['Card.tsx', 'Card.stories.tsx', 'generated/Gen.tsx'];
  const key = (file, line, column, rule, severity) =>
    `${file}:${line}:${column} ${rule} ${severity}`;
  // `name` is what Oxlint calls the plugin.
  const oxlintProblems = (name) => (output) =>
    output.diagnostics
      .filter((d) => d.code.startsWith(`${name}(`))
      .map((d) =>
        key(
          d.filename,
          d.labels[0].span.line,
          d.labels[0].span.column,
          `tasty/${d.code.slice(name.length + 1, -1)}`,
          d.severity === 'error' ? 'error' : 'warning',
        ),
      );
  const eslintConfig = `import tasty from '@tastyle/eslint-plugin';
import parser from ${JSON.stringify(pathToFileURL(require.resolve('@typescript-eslint/parser')).href)};
export default [
  { ignores: ['**/generated/**'] },
  {
    files: ['**/*.tsx'],
    languageOptions: { parser },
    plugins: { tasty },
    settings: { tasty: { mergeFunctions: ['mergeLayers'] } },
    rules: { 'tasty/no-raw-color-values': 'error', 'tasty/valid-preset': 'error', 'tasty/known-property': 'off' },
  },
  { files: ['**/*.stories.tsx'], rules: { 'tasty/no-raw-color-values': 'warn' } },
];
`;
  const projects = [
    {
      linter: linters.find((l) => l.name === 'oxlint'),
      files,
      problems: oxlintProblems('tasty'),
      // Oxlint reads the oxlint-disable comment on line 9.
      expected: [
        'Card.stories.tsx:3:45 tasty/no-raw-color-values warning',
        'Card.tsx:10:13 tasty/valid-preset error',
        'Card.tsx:15:43 tasty/no-raw-color-values error',
        'Card.tsx:7:11 tasty/no-raw-color-values error',
      ],
    },
    {
      // Without a `name` in the config, Oxlint names the plugin by its scope.
      linter: linters.find((l) => l.name === 'oxlint'),
      files: ['Card.stories.tsx'],
      setup: (dir) => {
        const config = join(dir, '.oxlintrc.json');
        writeFileSync(
          config,
          readFileSync(config, 'utf8')
            .replace(
              '{ "name": "tasty", "specifier": "@tastyle/eslint-plugin" }',
              '"@tastyle/eslint-plugin"',
            )
            .replaceAll('"tasty/', '"@tastyle/'),
        );
      },
      problems: oxlintProblems('@tastyle'),
      expected: ['Card.stories.tsx:3:45 tasty/no-raw-color-values warning'],
    },
    {
      linter: linters.find((l) => l.name === 'ESLint'),
      files,
      setup: (dir) => {
        rmSync(join(dir, '.oxlintrc.json'));
        writeFileSync(join(dir, 'eslint.config.mjs'), eslintConfig);
      },
      problems: (output, dir) =>
        output.flatMap((result) =>
          result.messages
            .filter((m) => m.ruleId?.startsWith('tasty/'))
            .map((m) =>
              key(
                result.filePath.slice(dir.length + 1),
                m.line,
                m.column,
                m.ruleId,
                m.severity === 2 ? 'error' : 'warning',
              ),
            ),
        ),
      // ESLint does not read oxlint-disable comments.
      expected: [
        'Card.stories.tsx:3:45 tasty/no-raw-color-values warning',
        'Card.tsx:10:13 tasty/valid-preset error',
        'Card.tsx:15:43 tasty/no-raw-color-values error',
        'Card.tsx:7:11 tasty/no-raw-color-values error',
        'Card.tsx:9:12 tasty/no-raw-color-values error',
      ],
    },
  ];
  for (const project of projects) {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'tasty-lint-check-')));
    try {
      cpSync(fileURLToPath(fixture), dir, { recursive: true });
      cpSync(
        fileURLToPath(
          new URL('./fixtures/harness/tasty.config.ts', import.meta.url),
        ),
        join(dir, 'tasty.config.ts'),
      );
      writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
      // The project installs the plugin, and the parser the tool needs.
      for (const [name, target] of [
        ['@tastyle/eslint-plugin', root],
        [
          '@typescript-eslint/parser',
          dirname(require.resolve('@typescript-eslint/parser/package.json')),
        ],
      ]) {
        mkdirSync(dirname(join(dir, 'node_modules', name)), {
          recursive: true,
        });
        symlinkSync(target, join(dir, 'node_modules', name));
      }
      project.setup?.(dir);

      const lint = spawnSync(
        process.execPath,
        [project.linter.bin, '--format', 'json', ...project.files],
        { cwd: dir, encoding: 'utf8', timeout: 60_000 },
      );
      assert.ifError(lint.error);
      const fromLinter = project.problems(JSON.parse(lint.stdout), dir).sort();
      assert.deepEqual(
        fromLinter,
        project.expected,
        `${project.linter.name}: the fixture project`,
      );

      const tool = spawnSync(
        process.execPath,
        [check, ...project.files, '--json'],
        {
          cwd: dir,
          encoding: 'utf8',
          timeout: 60_000,
          env: { ...process.env, HARNESSPM_PROJECT_DIR: dir },
        },
      );
      assert.ifError(tool.error);
      const fromTool = JSON.parse(tool.stdout)
        .problems.map((p) => key(p.file, p.line, p.column, p.rule, p.severity))
        .sort();
      assert.deepEqual(
        fromTool,
        fromLinter,
        `tasty-lint:check reports what ${project.linter.name} reports`,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  console.log(
    'tasty-lint:check: the same problems as oxlint and ESLint with the project config',
  );
}

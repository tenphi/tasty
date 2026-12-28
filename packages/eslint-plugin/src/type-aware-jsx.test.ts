import { Linter } from 'eslint';
import type { SourceCode } from 'eslint';
import ts from 'typescript';
import parser from '@typescript-eslint/parser';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import semver from 'semver';
import { RECHECK_MS } from './file-stamps.js';
import plugin from './index.js';

let linter: Linter;
let dir: string;
let filename: string;
// The package each describe block loads TypeScript from; the default is `typescript`.
let typescriptPackage: string | undefined;

beforeEach(() => {
  // Only the clock: other files' stamps are compared at most once a second.
  vi.useFakeTimers({ toFake: ['Date'] });
  dir = mkdtempSync(join(tmpdir(), 'tasty-types-'));
  linter = new Linter({ cwd: dir });
  cpSync(resolve('test/fixtures/type-aware'), dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), '{"name":"type-aware-fixture"}');
  filename = join(dir, 'consumer.tsx');
  writeFileSync(filename, '');
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

/** Let the next lint compare other files' stamps again. */
function aSecondLater(): void {
  vi.setSystemTime(Date.now() + RECHECK_MS);
}

/** The setting as written, plus the TypeScript package under test. */
function withTypeScript(option: unknown): unknown {
  if (!typescriptPackage) return option;
  if (option === true) return { typescript: typescriptPackage };
  if (option && typeof option === 'object' && !Array.isArray(option))
    return { ...option, typescript: typescriptPackage };
  return option;
}

function lint(
  code: string | SourceCode,
  typeAwareJSX: unknown = true,
  activeRules: Linter.RulesRecord = {
    'tasty/valid-value': 'error',
    'tasty/consistent-token-usage': 'error',
    'tasty/no-raw-color-values': 'error',
  },
) {
  return linter.verify(
    code,
    [
      {
        files: ['**/*.tsx'],
        languageOptions: {
          parser,
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
        plugins: { tasty: plugin },
        settings: { tasty: { typeAwareJSX: withTypeScript(typeAwareJSX) } },
        rules: activeRules,
      },
    ],
    { filename },
  );
}

function rules(code: string, option: unknown = true) {
  return lint(code, option).map((message) => message.ruleId);
}

describe.each([
  { name: 'TypeScript 5.6–6.x', typescript: undefined },
  { name: 'TypeScript 7', typescript: 'typescript-7' },
])('$name', ({ typescript }) => {
  beforeEach(() => {
    typescriptPackage = typescript;
  });
  afterEach(() => {
    typescriptPackage = undefined;
  });

  it('removes semantic collisions and preserves style diagnostics with either setting form', () => {
    const code = `import { TabDropIndicator, Box, Item } from './components';
      <TabDropIndicator position="after" marker="17px red" />;
      <Item marker="17px" gap="17px" />;
      <Box position="after" fill="red" />;`;
    // `fill="red"` is a valid color, so only no-raw-color-values reports it.
    const expected = [
      'tasty/consistent-token-usage',
      'tasty/valid-value',
      'tasty/no-raw-color-values',
    ];
    expect(rules(code)).toEqual(expected);
    expect(rules(code, { project: join(dir, 'tsconfig.json') })).toEqual(
      expected,
    );
    expect(rules(code, false)).toHaveLength(6);
  });

  it('checks the state keys of a style prop, not of a prop with the same name', () => {
    writeFileSync(
      join(dir, 'columns.tsx'),
      `export const Table = (props: { columns?: Record<string, string> }) => null;`,
    );
    const map = `{ _: '1x', 'hovered pressed': '2x' }`;
    const code = `import { Box } from './components';
      import { Table } from './columns';
      <Table columns={${map}} />;
      <Box gap={${map}} />;`;
    const lines = (typeAwareJSX: boolean) =>
      lint(code, typeAwareJSX, { 'tasty/valid-state-key': 'error' }).map(
        ({ line }) => line,
      );
    expect(lines(true)).toEqual([4]);
    expect(lines(false)).toEqual([3, 4]);
  });

  it('reports an empty or a bare text only where the prop is known to be a style', () => {
    writeFileSync(
      join(dir, 'texts.tsx'),
      `import type { Styles } from '@tastyle/react';
      export const Panel = (props: { content: string; gap?: string }) => null;
      export const Quote = (props: { content?: Styles['content'] }) => null;`,
    );
    const code = `import { Box } from './components';
      import { Panel, Quote } from './texts';
      import { Unknown } from './missing';
      <Panel content="Hello" gap="" />;
      <Panel content="" gap="2x #purple" />;
      <Unknown content="Hello" gap="" />;
      <Unknown content="" gap="2x #purple" />;
      <Quote content="Hello" />;
      <Quote content="" />;
      <Box gap="" />;`;
    const lines = (typeAwareJSX: boolean) =>
      lint(code, typeAwareJSX, { 'tasty/valid-value': 'error' }).map(
        ({ line }) => line,
      );
    // A color in \`gap\` is a mistake that no other prop is likely to have.
    expect(lines(true)).toEqual([5, 7, 8, 9, 10]);
    expect(lines(false)).toEqual([5, 7]);
  });

  // Before 9.15, ESLint looks for the config of a relative filename from the
  // folder of the process, finds none and runs no rule.
  it.skipIf(semver.lt(Linter.version, '9.15.0'))(
    'resolves relative Linter API filenames against the configured cwd',
    () => {
      filename = 'consumer.tsx';
      const code = `import { TabDropIndicator, Box } from './components';
      <TabDropIndicator position="after" />; <Box gap="17px" />;`;
      expect(rules(code)).toEqual(['tasty/consistent-token-usage']);
      expect(rules(code, { project: './tsconfig.json' })).toEqual([
        'tasty/consistent-token-usage',
      ]);
    },
  );

  it('follows aliases, reexports, member tags, mapped props and indexed style aliases', () => {
    writeFileSync(
      join(dir, 'barrel.ts'),
      `export { TabDropIndicator as Indicator, PartialBox, RetypedBox, StyleValueBox } from './components';`,
    );
    const code = `import * as UI from './barrel';
      import { Indicator as Alias } from './barrel';
      <UI.Indicator position="before" />; <Alias position="after" />;
      <UI.PartialBox position="before" gap="17px" />;
      <UI.RetypedBox gap="17px" />; <UI.StyleValueBox gap="17px" />;`;
    expect(rules(code)).toEqual([
      'tasty/valid-value',
      'tasty/consistent-token-usage',
      'tasty/consistent-token-usage',
      'tasty/consistent-token-usage',
    ]);
  });

  it('classifies the selected property of an indexed mixed-prop type', () => {
    const components = join(dir, 'components.tsx');
    writeFileSync(
      components,
      readFileSync(components, 'utf8') +
        `
      type MixedProps = BaseStyleProps & { marker?: Content };
      type CopiedContent = MixedProps['marker'];
      export const ProxyItem = (props: { marker?: CopiedContent }) => null;
      export const DirectItem = (props: { marker?: MixedProps['marker'] }) => null;
      export const ProxyBox = (props: { gap?: MixedProps['gap'] }) => null;`,
    );
    expect(
      rules(`import { ProxyItem, DirectItem, ProxyBox } from './components';
      <ProxyItem marker="17px" />; <DirectItem marker="17px" />;
      <ProxyBox gap="17px" />;`),
    ).toEqual(['tasty/consistent-token-usage']);
  });

  it('leaves the props a tasty() element passes on to its as component (#195)', () => {
    // React Aria's `maxHeight` is a number of pixels, not a Tasty value.
    mkdirSync(join(dir, 'node_modules/react-aria-components'), {
      recursive: true,
    });
    writeFileSync(
      join(dir, 'node_modules/react-aria-components/package.json'),
      '{"name":"react-aria-components","types":"index.d.ts"}',
    );
    writeFileSync(
      join(dir, 'node_modules/react-aria-components/index.d.ts'),
      `export declare const Popover: (props: { offset?: number; maxHeight?: number }) => null;`,
    );
    writeFileSync(
      join(dir, 'tasty.d.ts'),
      readFileSync(join(dir, 'tasty.d.ts'), 'utf8') +
        `
      export declare function tasty<P>(options: {
        as?: (props: P) => unknown;
        styles?: Styles;
        styleProps?: readonly string[];
      }): (props: P & BaseStyleProps) => null;`,
    );
    const code = `import { tasty } from '@tastyle/react';
      import { Popover as AriaPopover } from 'react-aria-components';
      const PopoverElement = tasty({ as: AriaPopover, styles: { fill: '#popover' } });
      const SizedPopover = tasty({ as: AriaPopover, styleProps: ['maxHeight'] });
      <PopoverElement offset={4} maxHeight={280} />;
      <AriaPopover offset={4} maxHeight={280} />;
      <SizedPopover maxHeight={280} />;`;
    expect(rules(code)).toEqual(['tasty/consistent-token-usage']);
    expect(rules(code, false)).toEqual(['tasty/consistent-token-usage']);
  });

  it('falls back for unresolved, untyped, primitive and ambiguous style props', () => {
    const code = `import { PrimitiveBox, UnknownBox, BrokenBox, MixedBox } from './components';
      <PrimitiveBox position="after" gap={17} />;
      <UnknownBox position="after" />; <Missing position="after" />;
      <BrokenBox position="after" />; <MixedBox position="after" />;`;
    expect(rules(code)).toEqual([
      'tasty/valid-value',
      'tasty/consistent-token-usage',
      'tasty/valid-value',
      'tasty/valid-value',
      'tasty/valid-value',
      'tasty/valid-value',
    ]);
  });

  it('preserves style checks when generic props are inferred as literal types', () => {
    const components = join(dir, 'components.tsx');
    writeFileSync(
      components,
      readFileSync(components, 'utf8') +
        `
      export const GenericGap = <T extends Styles['gap'],>(props: { gap: T }) => null;
      export const UnconstrainedGap = <T,>(props: { gap: T }) => null;
      export const GenericWidth = <T,>(props: { width: T | 'auto' }) => null;`,
    );
    expect(
      rules(`import { GenericGap, UnconstrainedGap, GenericWidth } from './components';
      <GenericGap gap="17px" />; <UnconstrainedGap gap="17px" />;
      <GenericWidth width={17} />;`),
    ).toEqual(Array(3).fill('tasty/consistent-token-usage'));
  });

  it('preserves value-preserving utility style origins and resolves concrete generic props', () => {
    const components = join(dir, 'components.tsx');
    writeFileSync(
      components,
      readFileSync(components, 'utf8') +
        `
      export const UtilityBox = (props: { gap?: NonNullable<StyleValue<'17px' | '1x'>> }) => null;
      export const ExtractBox = (props: { gap?: Extract<StyleValue<'17px' | '1x'>, string> }) => null;
      type GenericProps<T> = { marker?: T };
      export const SemanticGeneric = (props: GenericProps<Content>) => null;
      export const LiteralGeneric = (props: GenericProps<'before' | 'after'>) => null;
      export const UnrelatedGeneric = <T,>(props: GenericProps<Content> & { id: T }) => null;`,
    );
    const code = `import { UtilityBox, ExtractBox, SemanticGeneric, LiteralGeneric, UnrelatedGeneric } from './components';
      <UtilityBox gap="17px" />;
      <ExtractBox gap="17px" />;
      <SemanticGeneric marker="17px" />;
      <LiteralGeneric marker="after" />;
      <UnrelatedGeneric id={1} marker="17px" />;`;
    expect(lint(code).map(({ ruleId, line }) => ({ ruleId, line }))).toEqual([
      { ruleId: 'tasty/consistent-token-usage', line: 2 },
      { ruleId: 'tasty/consistent-token-usage', line: 3 },
    ]);
  });

  it('does not trace unused branches of conditional semantic props', () => {
    const components = join(dir, 'components.tsx');
    writeFileSync(
      components,
      readFileSync(components, 'utf8') +
        `
      type Conditional<T, U, Flag> = Flag extends true ? T : U;
      export const ConditionalItem = (props: { marker?: Conditional<StyleValue<'17px' | '1x'>, Content, false> }) => null;
      export const ExtractBox = (props: { gap?: Extract<StyleValue<'17px' | '1x'>, string> }) => null;`,
    );
    const code = `import { ConditionalItem, ExtractBox } from './components';
      <ConditionalItem marker="17px" />;
      <ExtractBox gap="17px" />;`;
    expect(lint(code).map(({ ruleId, line }) => ({ ruleId, line }))).toEqual([
      { ruleId: 'tasty/consistent-token-usage', line: 3 },
    ]);
  });

  it('retains utility style origins with the real Tasty declarations', () => {
    const config = JSON.parse(readFileSync(join(dir, 'tsconfig.json'), 'utf8'));
    delete config.compilerOptions.paths;
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(config));
    symlinkSync(resolve('node_modules'), join(dir, 'node_modules'), 'dir');
    writeFileSync(
      join(dir, 'components.tsx'),
      `import type { Styles, StyleValue } from '@tastyle/react';
      export const NonNullableBox = (props: { gap?: NonNullable<Styles['gap']> }) => null;
      export const ExtractBox = (props: { gap?: Extract<StyleValue<'17px' | '1x'>, string> }) => null;`,
    );
    expect(
      rules(`import { NonNullableBox, ExtractBox } from './components';
      <NonNullableBox gap="17px" />; <ExtractBox gap="17px" />;`),
    ).toEqual(Array(2).fill('tasty/consistent-token-usage'));
  }, 15000);

  it('keeps pixel checks on broad primitive intersections and literal unions', () => {
    const components = join(dir, 'components.tsx');
    writeFileSync(
      components,
      readFileSync(components, 'utf8') +
        `
      export const IntersectionGap = (props: { gap?: string & {} }) => null;
      export const IntersectionWidth = (props: { width?: number & {} }) => null;
      export const LiteralUnionGap = (props: { gap?: 'auto' | (string & {}) }) => null;`,
    );
    expect(
      rules(`import { IntersectionGap, IntersectionWidth, LiteralUnionGap } from './components';
      <IntersectionGap gap="17px" />; <IntersectionWidth width={17} />;
      <LiteralUnionGap gap="17px" />;`),
    ).toEqual(Array(3).fill('tasty/consistent-token-usage'));
  });

  it('excludes semantic aliases containing nested style types and conditional constraints', () => {
    const components = join(dir, 'components.tsx');
    writeFileSync(
      components,
      readFileSync(components, 'utf8') +
        `
      type SemanticEnvelope = { text: string; decoration?: Styles };
      export const SemanticNested = (props: { marker?: SemanticEnvelope }) => null;
      type ConditionalPosition = Styles extends object ? 'before' | 'after' : never;
      export const ConditionalComponent = (props: { position?: ConditionalPosition }) => null;
      type GenericPayload<T> = string | number | { contents: T };
      export const GenericSemantic = (props: { marker?: GenericPayload<Styles> }) => null;
      type DefaultPayload<T = Styles> = string | { contents: T };
      export const DefaultSemantic = (props: { marker?: DefaultPayload }) => null;`,
    );
    expect(
      rules(`import { SemanticNested, ConditionalComponent, GenericSemantic, DefaultSemantic } from './components';
      <SemanticNested marker={{ text: '17px' }} />;
      <ConditionalComponent position="after" />;
      <GenericSemantic marker="17px" />; <DefaultSemantic marker="17px" />;`),
    ).toEqual([]);
  });

  it('keeps style-object checks while excluding semantic JSX props', () => {
    expect(
      rules(`import { TabDropIndicator } from './components';
      <TabDropIndicator position="after" styles={{ position: 'after' }} />;
      const s: Styles = { position: 'after', gap: '17px' };`),
    ).toEqual([
      'tasty/valid-value',
      'tasty/valid-value',
      'tasty/consistent-token-usage',
    ]);
  });

  it('uses current in-memory source rather than the stale file on disk', () => {
    writeFileSync(
      filename,
      `import { Box } from './components'; <Box position="after" />;`,
    );
    expect(
      rules(
        `import { TabDropIndicator } from './components'; <TabDropIndicator position="after" />;`,
      ),
    ).toEqual([]);
    expect(rules(readFileSync(filename, 'utf8'))).toEqual([
      'tasty/valid-value',
    ]);
  });

  it('refreshes a cached project when an imported prop declaration changes', () => {
    const code = `import { TabDropIndicator } from './components'; <TabDropIndicator position="after" />;`;
    expect(rules(code)).toEqual([]);
    const components = join(dir, 'components.tsx');
    writeFileSync(
      components,
      readFileSync(components, 'utf8').replace(
        "position: 'before' | 'after'",
        "position: BaseStyleProps['position']",
      ),
    );
    aSecondLater();
    expect(rules(code)).toEqual(['tasty/valid-value']);
  });

  it('compares other files once a second, and the linted file every time', () => {
    const code = `import { TabDropIndicator } from './components'; <TabDropIndicator position="after" />;`;
    expect(rules(code)).toEqual([]);
    const components = join(dir, 'components.tsx');
    writeFileSync(
      components,
      readFileSync(components, 'utf8').replace(
        "position: 'before' | 'after'",
        "position: BaseStyleProps['position']",
      ),
    );
    // Within the second, another file keeps the declarations it had.
    expect(rules(code)).toEqual([]);
    aSecondLater();
    expect(rules(code)).toEqual(['tasty/valid-value']);
  });

  it('reads a saved or checked-out linted file at once', () => {
    const box = `import { Box } from './components'; <Box position="after" />;`;
    writeFileSync(filename, box);
    expect(rules(box)).toEqual(['tasty/valid-value']);
    // A stale program would not match the text and fall back to the heuristic.
    const tab = `import { TabDropIndicator } from './components'; <TabDropIndicator position="after" />;`;
    writeFileSync(filename, tab);
    expect(rules(tab)).toEqual([]);
  });

  it('refreshes inherited compiler config and keeps excluded files on the heuristic', () => {
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        extends: './tsconfig.base.json',
        include: ['*.ts', '*.tsx'],
      }),
    );
    writeFileSync(
      join(dir, 'tsconfig.base.json'),
      readFileSync(resolve('test/fixtures/type-aware/tsconfig.json'), 'utf8'),
    );
    const code = `import { TabDropIndicator } from './components'; <TabDropIndicator position="after" />;`;
    expect(rules(code)).toEqual([]);
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        extends: './tsconfig.base.json',
        include: ['components.tsx'],
      }),
    );
    aSecondLater();
    expect(rules(code)).toEqual(['tasty/valid-value']);
  });

  it('reports invalid opt-in settings and missing projects instead of silently ignoring them', () => {
    const code = '<Box position="after" />;';
    expect(() => lint(code, 'yes')).toThrow('typeAwareJSX must be');
    expect(() => lint(code, { project: join(dir, 'missing.json') })).toThrow();
    rmSync(join(dir, 'tsconfig.json'));
    expect(() => lint(code)).toThrow('could not find a tsconfig');
  });

  it('discovers new files included by the existing project', () => {
    const code = `import { TabDropIndicator } from './components'; <TabDropIndicator position="after" />;`;
    expect(rules(code)).toEqual([]);
    filename = join(dir, 'new-consumer.tsx');
    writeFileSync(filename, code);
    expect(rules(code)).toEqual([]);
  });

  it('discovers a first-linted unsaved file after its first save', () => {
    const code = `import { TabDropIndicator } from './components'; <TabDropIndicator position="after" />;`;
    expect(rules(code)).toEqual([]);
    filename = join(dir, 'unsaved.tsx');
    expect(rules(code)).toEqual(['tasty/valid-value']);
    writeFileSync(
      filename,
      `import { Box } from './components'; <Box position="after" />;`,
    );
    // Saving discovers the root; the current editor buffer still wins over disk.
    expect(rules(code)).toEqual([]);
    expect(rules(readFileSync(filename, 'utf8'))).toEqual([
      'tasty/valid-value',
    ]);
  });

  it('uses the current buffer when an excluded file becomes an imported dependency', () => {
    const config = JSON.parse(readFileSync(join(dir, 'tsconfig.json'), 'utf8'));
    config.include = ['components.tsx'];
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(config));
    writeFileSync(
      filename,
      `import { Box } from './components'; <Box position="after" />;`,
    );
    const code = `import { TabDropIndicator } from './components'; <TabDropIndicator position="after" />;`;
    expect(rules(code)).toEqual(['tasty/valid-value']);
    expect(rules(code)).toEqual(['tasty/valid-value']);
    const components = join(dir, 'components.tsx');
    writeFileSync(
      components,
      readFileSync(components, 'utf8') + "\nimport './consumer';",
    );
    aSecondLater();
    expect(rules(code)).toEqual([]);
    expect(rules(readFileSync(filename, 'utf8'))).toEqual([
      'tasty/valid-value',
    ]);
  });

  it('preserves style checks when a dependency uses a separate Tasty copy', () => {
    const nested = join(dir, 'node_modules/other/node_modules/@tastyle/core');
    mkdirSync(nested, { recursive: true });
    writeFileSync(
      join(nested, 'index.d.ts'),
      readFileSync(join(dir, 'tasty.d.ts'), 'utf8').replace(
        'position?: string;',
        "position?: 'static' | 'relative';",
      ),
    );
    writeFileSync(
      join(dir, 'nested.tsx'),
      `import type { BaseStyleProps } from './node_modules/other/node_modules/@tastyle/core';
      export const NestedBox = (props: BaseStyleProps) => null;`,
    );
    expect(
      rules(`import { NestedBox } from './nested';
      <NestedBox position="after" gap="17px" />;`),
    ).toEqual(['tasty/valid-value', 'tasty/consistent-token-usage']);
  });

  it('refreshes declarations when ESLint reuses an existing SourceCode object', () => {
    const code = `import { TabDropIndicator } from './components'; <TabDropIndicator position="after" />;`;
    expect(rules(code)).toEqual([]);
    const source = linter.getSourceCode();
    const components = join(dir, 'components.tsx');
    writeFileSync(
      components,
      readFileSync(components, 'utf8').replace(
        "position: 'before' | 'after'",
        "position: BaseStyleProps['position']",
      ),
    );
    aSecondLater();
    expect(lint(source).map((message) => message.ruleId)).toEqual([
      'tasty/valid-value',
    ]);
  });

  it('refreshes compiler configuration when ESLint reuses a SourceCode object', () => {
    const code = `import { TabDropIndicator } from './components'; <TabDropIndicator position="after" />;`;
    expect(rules(code)).toEqual([]);
    const source = linter.getSourceCode();
    const config = JSON.parse(readFileSync(join(dir, 'tsconfig.json'), 'utf8'));
    config.include = ['components.tsx'];
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(config));
    aSecondLater();
    expect(lint(source).map((message) => message.ruleId)).toEqual([
      'tasty/valid-value',
    ]);
  });

  it.each(['valid-color-token', 'valid-custom-property'])(
    'refreshes reused sources when only %s performs deferred checks',
    (rule) => {
      writeFileSync(
        join(dir, 'tasty.config.json'),
        JSON.stringify({ tokens: ['#known', '$known'] }),
      );
      const token = rule === 'valid-color-token' ? '#missing' : '$missing';
      const code = `import { Item } from './components'; <Item marker="${token}" />;`;
      const activeRules: Linter.RulesRecord = { [`tasty/${rule}`]: 'error' };
      expect(lint(code, true, activeRules)).toEqual([]);
      const source = linter.getSourceCode();
      const components = join(dir, 'components.tsx');
      writeFileSync(
        components,
        readFileSync(components, 'utf8').replaceAll(
          'marker?: Content',
          "marker?: Styles['fill']",
        ),
      );
      aSecondLater();
      expect(
        lint(source, true, activeRules).map((message) => message.ruleId),
      ).toEqual([`tasty/${rule}`]);
    },
  );

  it('keeps pixel checks on broad primitive unions while excluding content unions', () => {
    const components = join(dir, 'components.tsx');
    writeFileSync(
      components,
      readFileSync(components, 'utf8') +
        `
      export const CustomGap = (props: { gap?: string | 0 }) => null;
      export const CustomWidth = (props: { width?: number | 'auto' }) => null;`,
    );
    expect(
      rules(`import { CustomGap, CustomWidth, Item } from './components';
      <CustomGap gap="17px" />; <CustomWidth width={17} />; <Item marker="17px" />;`),
    ).toEqual(['tasty/consistent-token-usage', 'tasty/consistent-token-usage']);
  });

  it('asks for prop types only when a JSX value would be reported', () => {
    // Without a tsconfig, any question to the compiler throws.
    rmSync(join(dir, 'tsconfig.json'));
    expect(
      rules('<Box position="relative" gap="2x" fill="#purple" padding />;'),
    ).toEqual([]);
    expect(() => rules('<Box position="after" />;')).toThrow(
      'could not find a tsconfig',
    );
  });

  it('avoids TypeScript project analysis for opaque JSX values', () => {
    rmSync(join(dir, 'tsconfig.json'));
    expect(
      rules(
        '<Box gap={value} position={getPosition()} fill={`rgb(${r}, 0, 0)`} />;',
      ),
    ).toEqual([]);
  });

  it('lets no-protected-restyle skip semantic props that share a style name', () => {
    const tsconfig = JSON.parse(
      readFileSync(join(dir, 'tsconfig.json'), 'utf8'),
    );
    tsconfig.compilerOptions.paths['@my-org/ui'] = ['./components.tsx'];
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(tsconfig));
    writeFileSync(
      join(dir, 'tasty.config.json'),
      JSON.stringify({ protectedComponents: [{ source: '@my-org/ui' }] }),
    );
    const code = `import { TabDropIndicator, Box } from '@my-org/ui';
      <TabDropIndicator position="after" />;
      <Box position="absolute" fill="#danger" />;`;
    const active = { 'tasty/no-protected-restyle': 'error' } as const;
    // Each message starts with the reported prop: "'fill' restyles ...".
    const props = (typeAwareJSX: boolean) =>
      lint(code, typeAwareJSX, active).map(
        (message) => message.message.split("'")[1],
      );
    expect(props(true)).toEqual(['position', 'fill']);
    expect(props(false)).toEqual(['position', 'position', 'fill']);
  });

  it('classifies components from other packages by their types', () => {
    // Without types, a package outside `importSources` is taken to own its props;
    // with them, a component that declares Tasty style props is still checked.
    const tsconfig = JSON.parse(
      readFileSync(join(dir, 'tsconfig.json'), 'utf8'),
    );
    tsconfig.compilerOptions.paths['@vendor/ui'] = ['./components.tsx'];
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(tsconfig));
    const code = `import { TabDropIndicator, Box } from '@vendor/ui';
      <TabDropIndicator position="after" />; <Box position="after" />;`;
    expect(rules(code)).toEqual(['tasty/valid-value']);
    expect(rules(code, false)).toEqual([]);
    // Where the types do not decide, the package does, as without types.
    expect(
      rules(`import { UnknownBox } from '@vendor/ui';
      import { UnknownBox as LocalBox } from './components';
      <UnknownBox position="after" />; <LocalBox position="after" />;`),
    ).toEqual(['tasty/valid-value']);
  });
});

describe('TypeScript 7', () => {
  beforeEach(() => {
    typescriptPackage = 'typescript-7';
  });
  afterEach(() => {
    typescriptPackage = undefined;
  });

  it('reads a referenced project from its sources, as editors do', () => {
    mkdirSync(join(dir, 'child/src'), { recursive: true });
    const config = JSON.parse(readFileSync(join(dir, 'tsconfig.json'), 'utf8'));
    config.references = [{ path: './child' }];
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(config));
    writeFileSync(
      join(dir, 'child/tsconfig.json'),
      JSON.stringify({
        compilerOptions: { composite: true, rootDir: './src', outDir: './out' },
        include: ['src/*.tsx'],
      }),
    );
    const component = join(dir, 'child/src/component.tsx');
    writeFileSync(
      component,
      `export const Indicator = (props: { position: 'before' | 'after' }) => null;`,
    );
    const code = `import { Indicator } from './child/src/component'; <Indicator position="after" />;`;
    expect(rules(code)).toEqual([]);
    writeFileSync(
      component,
      `import type { Styles } from '../../tasty'; export const Indicator = (props: { position: Styles['position'] }) => null;`,
    );
    aSecondLater();
    expect(rules(code)).toEqual(['tasty/valid-value']);
  });
});

// TypeScript 7 reads referenced projects from their sources instead.
it.each(['tsconfig.json', 'tsconfig.base.json'])(
  'refreshes referenced project declarations after changing %s',
  (changedConfig) => {
    for (const path of ['child/src', 'child/d1', 'child/d2'])
      mkdirSync(join(dir, path), { recursive: true });
    const config = JSON.parse(readFileSync(join(dir, 'tsconfig.json'), 'utf8'));
    config.references = [{ path: './child' }];
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(config));
    const child = {
      compilerOptions: {
        composite: true,
        declaration: true,
        rootDir: './src',
        outDir: './d1',
        module: 'ESNext',
      },
      include: ['src/*.tsx'],
    };
    writeFileSync(join(dir, 'child/tsconfig.base.json'), JSON.stringify(child));
    writeFileSync(
      join(dir, 'child/tsconfig.json'),
      JSON.stringify({ extends: './tsconfig.base.json' }),
    );
    writeFileSync(
      join(dir, 'child/src/component.tsx'),
      `export const Indicator = (props: { position: 'before' | 'after' }) => null;`,
    );
    writeFileSync(
      join(dir, 'child/d1/component.d.ts'),
      `export declare const Indicator: (props: { position: 'before' | 'after' }) => null;`,
    );
    writeFileSync(
      join(dir, 'child/d2/component.d.ts'),
      `import type { Styles } from '../../tasty'; export declare const Indicator: (props: { position: Styles['position'] }) => null;`,
    );
    const code = `import { Indicator } from './child/src/component'; <Indicator position="after" />;`;
    expect(rules(code)).toEqual([]);
    child.compilerOptions.outDir = './d2';
    writeFileSync(join(dir, 'child', changedConfig), JSON.stringify(child));
    expect(rules(code)).toEqual(['tasty/valid-value']);
  },
);

// The classic API reads files through ts.sys, which TypeScript 7 does not have.
it('reuses unchanged imported source files while rebuilding for changed buffers', () => {
  const code = `import { TabDropIndicator } from './components'; <TabDropIndicator position="after" />;`;
  expect(rules(code)).toEqual([]);
  const readFile = vi.spyOn(ts.sys, 'readFile');
  try {
    expect(rules('\n' + code)).toEqual([]);
    expect(
      readFile.mock.calls.some(
        ([file]) => file === join(dir, 'components.tsx'),
      ),
    ).toBe(false);
  } finally {
    readFile.mockRestore();
  }
});

it('keeps the cached compiler graph for repeatedly excluded files', () => {
  const config = JSON.parse(readFileSync(join(dir, 'tsconfig.json'), 'utf8'));
  config.include = ['components.tsx'];
  writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(config));
  const code = `import { TabDropIndicator } from './components'; <TabDropIndicator position="after" />;`;
  writeFileSync(filename, code);
  expect(rules(code)).toEqual(['tasty/valid-value']);
  const readFile = vi.spyOn(ts.sys, 'readFile');
  try {
    expect(rules(code)).toEqual(['tasty/valid-value']);
    expect(rules(code)).toEqual(['tasty/valid-value']);
    expect(
      readFile.mock.calls.some(
        ([file]) => file === join(dir, 'components.tsx'),
      ),
    ).toBe(false);
  } finally {
    readFile.mockRestore();
  }
});

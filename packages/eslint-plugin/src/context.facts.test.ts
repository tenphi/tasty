import fs, {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import path, { dirname, join } from 'node:path';
import { Linter, type SourceCode } from 'eslint';
import plugin, { recommended } from './index.js';

/** What the rules share in one file: the config, and what they found out. */

const ALL_RULES = recommended as Linter.RulesRecord;

let root: string;
let linter: Linter;
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'tasty-facts-')));
  // One for all runs of a test, as in an editor.
  linter = new Linter({ cwd: root });
  write('package.json', '{}');
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

let writes = 0;
function write(path: string, content: string) {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  // Two writes in one tick of the clock would have the same time.
  const time = new Date(Date.now() + ++writes * 1000);
  utimesSync(file, time, time);
}
const writeStates = (path: string, ...states: string[]) =>
  write(path, JSON.stringify({ states }));

function lint(path: string, code: string | SourceCode, rules = ALL_RULES) {
  const messages = linter.verify(
    code,
    {
      files: ['**/*.jsx'],
      plugins: { tasty: plugin as never },
      languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
      rules,
    },
    { filename: join(root, path) },
  );
  expect(messages.filter(({ ruleId }) => ruleId === null)).toEqual([]);
  return messages;
}

describe('calls to the file system', () => {
  /** The calls for one file more, once everything is loaded. */
  function fileSystemCalls(code: string) {
    lint('src/a/b/warm-up.jsx', code);
    const names = [
      'existsSync',
      'lstatSync',
      'openSync',
      'readFileSync',
      'readdirSync',
      'realpathSync',
      'statSync',
    ] as const;
    const spies = names.map((name) => vi.spyOn(fs, name));
    // To find the file of an import takes time too, without a call.
    const resolve = vi.spyOn(path, 'resolve');
    syncBuiltinESMExports();
    try {
      lint('src/a/b/file.jsx', code);
      const imports = resolve.mock.calls.filter(([, to]) => /^\./.test(to));
      return [
        ...spies.flatMap((spy, i) =>
          spy.mock.calls.map(([file]) => `${names[i]} ${file}`),
        ),
        ...imports.map((args) => `resolve ${args.join(' ')}`),
      ];
    } finally {
      vi.restoreAllMocks();
      syncBuiltinESMExports();
    }
  }

  it.each([
    ['without Tasty', 'export const a = 1;', 'tasty.config.json'],
    [
      'with components of other modules',
      `import { tasty } from '@tastyle/react';
import { Panel, Title, Text } from './ui';
const Card = tasty({ styles: { fill: '#white' } });
export const a = (
  <Panel className="a" style={{ margin: 0 }}>
    <Title styles={{ fill: '#white' }} /><Text /><Card width="10x" />
  </Panel>
);`,
      'src/a/b/ui/text.jsx',
    ],
  ])('ask once for each path, in a file %s', (_, code, path) => {
    writeStates('tasty.config.json', '@mobile');
    write(
      'src/a/b/ui/index.jsx',
      `export * from './panel'; export * from './text';`,
    );
    for (const [file, names] of [
      ['panel', ['Panel', 'Title']],
      ['text', ['Text']],
    ] as const) {
      write(
        `src/a/b/ui/${file}.jsx`,
        [
          `import { tasty } from '@tastyle/react';`,
          ...names.map((name) => `export const ${name} = tasty({ as: 'p' });`),
        ].join('\n'),
      );
    }

    const calls = fileSystemCalls(code);
    expect(calls).toContain(`statSync ${join(root, path)}`);
    expect(calls).toEqual([...new Set(calls)]);
  });
});

describe('config files in a process that stays open', () => {
  const rules: Linter.RulesRecord = { 'tasty/no-unknown-state-alias': 'error' };
  const code = `import { tasty } from '@tastyle/react';
tasty({ styles: { fill: { _: '#white', '@a': '#black', '@b': '#dark' } } });`;
  const unknownStates = (source: string | SourceCode = code) =>
    lint('src/file.jsx', source, rules).map(
      ({ message }) => /: "(@\w+)" is not defined/.exec(message)?.[1],
    );

  it('reads a changed config at once', () => {
    writeStates('tasty.config.json', '@a');
    expect(unknownStates()).toEqual(['@b']);
    writeStates('tasty.config.json', '@b');
    expect(unknownStates()).toEqual(['@a']);
  });

  it('notices a new and a removed config', () => {
    writeStates('tasty.config.json', '@a');
    expect(unknownStates()).toEqual(['@b']);
    writeStates('src/tasty.config.json', '@b');
    expect(unknownStates()).toEqual([]);
    rmSync(join(root, 'src/tasty.config.json'));
    expect(unknownStates()).toEqual(['@b']);
    // Without a list of states, the rule has nothing to compare with.
    rmSync(join(root, 'tasty.config.json'));
    expect(unknownStates()).toEqual([]);
  });

  it('reads the config again for a SourceCode that ESLint gets again', () => {
    writeStates('tasty.config.json', '@a');
    expect(unknownStates()).toEqual(['@b']);
    const sourceCode = linter.getSourceCode();
    writeStates('tasty.config.json', '@b');
    expect(unknownStates(sourceCode)).toEqual(['@a']);
  });
});

it('reports the same for all rules together and for each alone', () => {
  writeStates('tasty.config.json', '@a');
  write(
    'styled.jsx',
    `import { tasty } from '@tastyle/react';
export const Panel = tasty({ as: 'p' });`,
  );
  // The first styles are visited before the import that makes them styles.
  const code = `
const WIDE = '@media(w > 40rem)';
tasty({ styles: { paddding: '1x', fill: { _: 'red', [WIDE]: '#a' }, inset: { _: '0', [WIDE]: '1x' } } });
import { tasty, mergeStyles } from '@tastyle/react';
import { Panel } from './styled';
const cardStyles = { fill: { '@b': '#a' } };
export function A({ on, styles }) {
  let own = { top: '1px', fill: { on: '#a !important' } };
  own = { ...styles, own, transition: 'fill .2s' };
  return <Panel className="a" styles={mergeStyles(on ? { width: 'calc(1x + 2x)' } : null, own)} />;
}`;
  const report = (rules: Linter.RulesRecord) =>
    lint('file.jsx', code, rules)
      .map(({ line, column, ruleId }) => `${line}:${column} ${ruleId}`)
      .sort();

  const together = report(ALL_RULES);
  const alone = Object.entries(ALL_RULES).flatMap(([rule, level]) =>
    report({ [rule]: level }),
  );
  expect(together.length).toBeGreaterThan(10);
  expect(together).toEqual(alone.sort());
});

it('keeps no answer that was found while another object is resolved', () => {
  // The way from the first object to `styles={both}` goes through the second,
  // which leads back to `both` and has no answer at that time.
  const code = `function A() {
  let own = { top: '1px' };
  const both = own;
  own = { Title: both, paddding: '1x' };
  return <Panel styles={both} />;
}`;
  const messages = lint('file.jsx', code, { 'tasty/known-property': 'error' });
  expect(messages.map(({ line }) => line)).toEqual([4]);
});

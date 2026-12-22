import { Linter } from 'eslint';
import parser from '@typescript-eslint/parser';
import ts from 'typescript';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type * as NodeModule from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import plugin from './index.js';

// What `require('typescript')` returns inside the plugin; an Error is thrown,
// and a string names the package that stands in for `typescript` and its entries.
const installed = vi.hoisted(() => ({ typescript: undefined as unknown }));

vi.mock('node:module', async (importOriginal) => {
  const actual = await importOriginal<typeof NodeModule>();
  return {
    ...actual,
    createRequire(url: string | URL) {
      const require = actual.createRequire(url);
      const alias = (id: string) =>
        typeof installed.typescript === 'string' &&
        (id === 'typescript' || id.startsWith('typescript/'))
          ? installed.typescript + id.slice('typescript'.length)
          : id;
      return Object.assign(
        (id: string) => {
          if (id !== 'typescript' || typeof installed.typescript === 'string')
            return require(alias(id));
          if (installed.typescript instanceof Error) throw installed.typescript;
          return installed.typescript;
        },
        require,
        { resolve: (id: string) => require.resolve(alias(id)) },
      );
    },
  };
});

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tasty-typescript-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function lint(code = '<Box position="after" />;') {
  return new Linter({ cwd: dir }).verify(
    code,
    [
      {
        files: ['**/*.tsx'],
        languageOptions: {
          parser,
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
        plugins: { tasty: plugin },
        settings: { tasty: { typeAwareJSX: true } },
        rules: { 'tasty/valid-value': 'error' },
      },
    ],
    { filename: join(dir, 'consumer.tsx') },
  );
}

it('reports a missing TypeScript install', () => {
  installed.typescript = new Error("Cannot find module 'typescript'");
  expect(lint).toThrow(
    'tasty: typeAwareJSX requires TypeScript. Install typescript as a dev dependency.',
  );
});

it('reports TypeScript 7.0, which has no compiler API', () => {
  installed.typescript = { version: '7.0.2', versionMajorMinor: '7.0' };
  expect(lint).toThrow(
    'tasty: typeAwareJSX requires the TypeScript compiler API, which typescript 7.0.2 does not provide. Install TypeScript 5.6–6.x, or 7.1 or later on Node 20.19 or later, as a dev dependency.',
  );
  installed.typescript = {};
  expect(lint).toThrow(
    'which the installed typescript does not provide. Install TypeScript 5.6–6.x, or 7.1',
  );
});

it('loads a supported TypeScript after an unusable one', () => {
  installed.typescript = { version: '7.0.2' };
  expect(lint).toThrow('typescript 7.0.2 does not provide');
  installed.typescript = ts;
  expect(lint).toThrow('could not find a tsconfig');
});

it('uses the compiler API of TypeScript 7.1 and later', () => {
  installed.typescript = 'typescript-7';
  cpSync(resolve('test/fixtures/type-aware'), dir, { recursive: true });
  const code = `import { TabDropIndicator, Box } from './components';
    <TabDropIndicator position="after" />; <Box position="after" />;`;
  writeFileSync(join(dir, 'consumer.tsx'), code);
  expect(lint(code).map((message) => message.ruleId)).toEqual([
    'tasty/valid-value',
  ]);
});

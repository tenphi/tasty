/**
 * What an editor says about a mistake in styles, and the declarations that a
 * library publishes. `type-tests` can't tell: a `@ts-expect-error` takes any
 * error, and they emit nothing.
 */

import path from 'node:path';

import ts from 'typescript';

const FILE = path.resolve(import.meta.dirname, 'virtual.ts');

/** What TypeScript 6 makes of this code. 5 does the same. */
function compile(code: string): { errors: string[]; declarations: string } {
  const root = path.resolve(import.meta.dirname, '../../../tsconfig.json');
  const { options } = ts.getParsedCommandLineOfConfigFile(root, undefined, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: ({ messageText }) => {
      throw new Error(String(messageText));
    },
  })!;
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists } = host;
  host.fileExists = (file) => file === FILE || fileExists(file);
  host.getSourceFile = (file, target) =>
    file === FILE
      ? ts.createSourceFile(file, code, target)
      : getSourceFile.call(host, file, target);

  const program = ts.createProgram(
    [FILE],
    { ...options, noEmit: false, declaration: true },
    host,
  );
  const file = program.getSourceFile(FILE);
  let declarations = '';
  const { diagnostics } = program.emit(
    file,
    (_name, text) => (declarations = text),
    undefined,
    true,
  );
  const errors = [...program.getSemanticDiagnostics(file), ...diagnostics].map(
    ({ messageText }) => ts.flattenDiagnosticMessageText(messageText, '\n'),
  );
  return { errors, declarations };
}

it('says what to write for a wrong key in a sub-element', () => {
  const { errors } = compile(`
    import type { Styles } from '@tastyle/react';
    export const state: Styles = {
      Title: { fill: '#a', '&:hover': { fill: '#b' } },
    };
    export const pseudoElement: Styles = {
      Title: { Icon: { fill: '#a', '&::before': { fill: '#b' } } },
    };
    export const oldDefault: Styles = { Title: { fill: { '': '#a' } } };
  `);

  expect(errors).toEqual([
    expect.stringContaining('Write the state in the value of a style'),
    expect.stringContaining('Write a sub-element'),
    expect.stringContaining('The default state is `_`'),
  ]);
}, 60_000);

it('lets a library publish types that it takes from styles', () => {
  const { errors, declarations } = compile(`
    import type { Styles } from '@tastyle/react';
    declare const styles: Styles;
    export function getTitle(s: Styles) { return s.Title; }
    export const useParts = (s?: Styles) => ({ title: s?.Title });
    export const byKey = (s: Styles, k: string) => s[k];
    export const values = Object.values(styles);
    export class K { title = styles.Title; }
  `);

  expect(errors).toEqual([]);
  // A path into Tasty would work here, but not in an app.
  expect(new Set(declarations.match(/(?<=import\(").*?(?=")/g))).toEqual(
    new Set(['@tastyle/react']),
  );
}, 60_000);

/**
 * What an editor says about a mistake in styles. `type-tests` can't tell: a
 * `@ts-expect-error` takes any error.
 */

import path from 'node:path';

import ts from 'typescript';

const FILE = path.resolve(import.meta.dirname, 'virtual.ts');

/** The errors of TypeScript 6 for this code. They are those of 5 too. */
function check(code: string): string[] {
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

  const program = ts.createProgram([FILE], options, host);
  return program
    .getSemanticDiagnostics(program.getSourceFile(FILE))
    .map(({ messageText }) =>
      ts.flattenDiagnosticMessageText(messageText, '\n'),
    );
}

it('says what to write for a wrong key in a sub-element', () => {
  const errors = check(`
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

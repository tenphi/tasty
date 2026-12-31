/**
 * What an editor says about a mistake in styles, what it suggests, how much
 * work that is, and the declarations that a library publishes. `type-tests`
 * can't tell: a `@ts-expect-error` takes any error, and they emit nothing.
 */

import path from 'node:path';

import ts from 'typescript';

const FILE = path.resolve(import.meta.dirname, 'virtual.tsx');
const ROOT = path.resolve(import.meta.dirname, '../../..');

const { options } = ts.getParsedCommandLineOfConfigFile(
  path.join(ROOT, 'tsconfig.json'),
  undefined,
  {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: ({ messageText }) => {
      throw new Error(String(messageText));
    },
  },
)!;

/** What TypeScript 6 makes of this code. 5 does the same. */
function compile(code: string): {
  errors: string[];
  declarations: string;
  types: number;
} {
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
  return { errors, declarations, types: program.getTypeCount() };
}

/** What an editor suggests at the `|` of each of these. */
function suggest(calls: string[]): string[][] {
  let code = '';
  let version = 0;
  const service = ts.createLanguageService({
    ...ts.sys,
    useCaseSensitiveFileNames: () => true,
    getCurrentDirectory: () => ROOT,
    getCompilationSettings: () => options,
    getDefaultLibFileName: ts.getDefaultLibFilePath,
    getScriptFileNames: () => [FILE],
    getScriptVersion: (file) => (file === FILE ? String(version) : ''),
    getScriptSnapshot: (file) => {
      const text = file === FILE ? code : ts.sys.readFile(file);
      return text === undefined
        ? undefined
        : ts.ScriptSnapshot.fromString(text);
    },
    fileExists: (file) => file === FILE || ts.sys.fileExists(file),
  });

  return calls.map((call) => {
    code = `import { tasty } from '@tastyle/react'; tasty(${call});`;
    const position = code.indexOf('|');
    code = code.replace('|', '');
    version++;

    const list = service.getCompletionsAtPosition(FILE, position, {});
    return list?.entries.map(({ name }) => name) ?? [];
  });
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

// Each step had twice the text of the one before. After six or seven of them,
// TypeScript stops: "The inferred type of this node exceeds the maximum length".
it('publishes an extension of an extension in a few lines', () => {
  const { errors, declarations } = compile(`
    import { tasty } from '@tastyle/react';
    export const A = tasty({ as: 'button', modProps: ['isBusy'] });
    export const B = tasty(A, { styles: { padding: '1x' } });
    export const C = tasty(B, { styleProps: ['gap'] as const });
    export const D = tasty(C, { variants: { primary: { fill: '#a' } } });
  `);

  expect(errors).toEqual([]);
  expect(declarations.length).toBeLessThan(5_000);
}, 60_000);

// TypeScript writes the props out here, and a list of their names has only the
// ones that the library knows.
it('lets an app add props to the components of a library', () => {
  const { errors, declarations } = compile(`
    import { tasty } from '@tastyle/react';
    import { type ComponentProps, forwardRef } from 'react';
    const Root = tasty({ as: 'button' });
    export const Field = forwardRef<
      HTMLButtonElement,
      Omit<ComponentProps<typeof Root>, 'ref'>
    >((props, ref) => <Root {...props} ref={ref} />);
  `);
  expect(errors).toEqual([]);

  const app = compile(`${declarations}
    declare module '@tastyle/react' {
      interface TastyCustomProps { tone: 'soft' | 'strong' }
      interface TastyBaseStylePropNames { margin: true }
    }
    export const field = <Field tone="soft" margin="1x" />;
  `);
  expect(app.errors).toEqual([]);
}, 60_000);

it('suggests the names in the options of tasty()', () => {
  const [styleProps, element, component, extension] = suggest([
    `{ styleProps: ['fill', '|'] }`,
    `{ elements: { Title: '|' } }`,
    `{ as: 'a', | }`,
    `tasty({}), { styleProps: ['|'] }`,
  ]);

  expect(styleProps).toContain('padding');
  expect(element).toContain('h2');
  expect(component).toContain('styleProps');
  expect(extension).toContain('padding');
}, 60_000);

it('suggests the registered colors', () => {
  const [colors] = suggest([
    `{ styles: { fill: '|' } });
    declare module '@tastyle/react' { interface TastyNamedColors { brand: true } }
    tasty({}`,
  ]);

  expect(colors).toEqual(expect.arrayContaining(['#brand', '#brand.50']));
}, 60_000);

// With all the tags of HTML and SVG, it is 22,000 types and 10 seconds.
it('compares only the props of the tag that a component has', () => {
  const { errors, types } = compile(`
    import { tasty } from '@tastyle/react';
    const Link = tasty({ as: 'a', styleProps: ['fill'] });
    export const link = <Link href="/" fill="#a" />;
  `);

  expect(errors).toEqual([]);
  expect(types).toBeLessThan(10_000);
}, 60_000);

// Each component goes through these types for each color in its styles.
it('has few types for each registered color', () => {
  const { errors, types } = compile(`
    import { tasty } from '@tastyle/react';
    type Digit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
    declare module '@tastyle/react' {
      interface TastyNamedColors extends Record<\`c\${Digit}\${Digit}\`, true> {}
    }
    export const Card = tasty({
      styles: { fill: { _: '#c1', hovered: '#c1.05' } },
    });
  `);

  expect(errors).toEqual([]);
  expect(types).toBeLessThan(20_000);
}, 60_000);

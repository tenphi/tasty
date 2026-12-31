import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { parseSync, transformSync } from '@babel/core';
import * as t from '@babel/types';
import ts from 'typescript';

import { resetConfig } from '@tastyle/core/src/config';

import babelPlugin from './babel';
import { evaluateObjectExpression } from './static-eval';
import { clearWriterCache } from './writer-cache';

const IMPORT = "import { tastyStatic } from '@tastyle/compiler/static';\n";

/** Writes `files` into a new temporary folder; returns its real path. */
function createProject(files: Record<string, string>): string {
  const dir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'tasty-base-')),
  );

  writeFiles(dir, files);

  return dir;
}

function writeFiles(dir: string, files: Record<string, string>): void {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);

    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
}

/** Transforms one file of a project, with the plugin writing to its folder. */
function transform(
  dir: string,
  name: string,
  options: Record<string, unknown> = {},
  parserOpts: object = {},
): string {
  const filename = path.join(dir, name);
  const result = transformSync(fs.readFileSync(filename, 'utf8'), {
    filename,
    babelrc: false,
    configFile: false,
    parserOpts: {
      ...parserOpts,
      plugins: name.endsWith('.tsx') ? ['typescript', 'jsx'] : ['typescript'],
    },
    plugins: [
      [babelPlugin, { output: path.join(dir, 'tasty.css'), ...options }],
    ],
  });

  return result!.code!;
}

/** The StaticStyle a compiled file exports as `name`. */
function exported(
  code: string,
  name: string,
): { className: string; styles: Record<string, unknown> } {
  const ast = parseSync(code, {
    babelrc: false,
    configFile: false,
    sourceType: 'module',
  })!;

  for (const statement of ast.program.body) {
    if (
      !t.isExportNamedDeclaration(statement) ||
      !t.isVariableDeclaration(statement.declaration)
    ) {
      continue;
    }

    for (const declarator of statement.declaration.declarations) {
      if (!t.isIdentifier(declarator.id, { name })) continue;

      let init = declarator.init!;

      if (t.isSequenceExpression(init)) {
        init = init.expressions[init.expressions.length - 1];
      }

      const property = (key: string) =>
        (init as t.ObjectExpression).properties.find(
          (p): p is t.ObjectProperty =>
            t.isObjectProperty(p) && t.isIdentifier(p.key, { name: key }),
        )!.value;

      return {
        className: (property('className') as t.StringLiteral).value,
        styles: evaluateObjectExpression(
          property('styles') as t.ObjectExpression,
          (_node, message) => new Error(message),
        ),
      };
    }
  }

  throw new Error(`The code exports no '${name}':\n${code}`);
}

const CARD = `${IMPORT}export const cardStyles = tastyStatic({ padding: '2x', fill: '#white' });\n`;

describe('tastyStatic(base, styles) with a base from another file', () => {
  const dirs: string[] = [];

  function project(files: Record<string, string>): string {
    const dir = createProject(files);
    dirs.push(dir);
    return dir;
  }

  afterEach(() => {
    clearWriterCache();
    resetConfig();

    for (const dir of dirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('compiles the same in either transform order', () => {
    const files = {
      'card.ts': CARD,
      'wide.ts': `${IMPORT}import { cardStyles } from './card';
export const wideCard = tastyStatic(cardStyles, { width: '100%' });\n`,
    };

    const extenderFirst = project(files);
    const before = exported(transform(extenderFirst, 'wide.ts'), 'wideCard');
    transform(extenderFirst, 'card.ts');
    clearWriterCache();

    const baseFirst = project(files);
    transform(baseFirst, 'card.ts');
    const after = exported(transform(baseFirst, 'wide.ts'), 'wideCard');

    expect(before.styles).toEqual({
      padding: '2x',
      fill: '#white',
      width: '100%',
    });
    expect(after).toEqual(before);
  });

  it('follows an import under another name, and a default import', () => {
    const dir = project({
      'card.ts': `${CARD}export default tastyStatic(cardStyles, { radius: '1r' });\n`,
      'wide.ts': `${IMPORT}import { cardStyles as base } from './card';
import roundCard from './card';
export const wideCard = tastyStatic(base, { width: '100%' });
export const roundWide = tastyStatic(roundCard, { width: '100%' });\n`,
    });
    const code = transform(dir, 'wide.ts');

    expect(exported(code, 'wideCard').styles).toEqual({
      padding: '2x',
      fill: '#white',
      width: '100%',
    });
    expect(exported(code, 'roundWide').styles).toEqual({
      padding: '2x',
      fill: '#white',
      radius: '1r',
      width: '100%',
    });
  });

  it('uses the module the base is imported from, not a same-named style', () => {
    const dir = project({
      'card.ts': `${IMPORT}export const baseStyles = tastyStatic({ fill: '#card-fill' });\n`,
      'button.ts': `${IMPORT}export const baseStyles = tastyStatic({ fill: '#button-fill' });\n`,
      'wide.ts': `${IMPORT}import { baseStyles } from './card';
export const wideCard = tastyStatic(baseStyles, { width: '100%' });\n`,
    });

    transform(dir, 'card.ts');
    transform(dir, 'button.ts');

    expect(exported(transform(dir, 'wide.ts'), 'wideCard').styles).toEqual({
      fill: '#card-fill',
      width: '100%',
    });
  });

  it('follows local exports, re-exports and barrel files', () => {
    const dir = project({
      'components/card.ts': `${IMPORT}const card = tastyStatic({ fill: '#white' });
export { card as cardStyles };\n`,
      'components/button.ts': `${IMPORT}export const buttonStyles = tastyStatic({ fill: '#purple' });\n`,
      'components/index.ts': `export { cardStyles as card } from './card';
export * from './button';\n`,
      'page.ts': `${IMPORT}import { card, buttonStyles } from './components';
export const pageCard = tastyStatic(card, { width: '100%' });
export const pageButton = tastyStatic(buttonStyles, { width: '100%' });\n`,
    });
    const code = transform(dir, 'page.ts');

    expect(exported(code, 'pageCard').styles).toEqual({
      fill: '#white',
      width: '100%',
    });
    expect(exported(code, 'pageButton').styles).toEqual({
      fill: '#purple',
      width: '100%',
    });
  });

  it('follows namespace imports and namespace re-exports', () => {
    const dir = project({
      'card.ts': CARD,
      'lib.ts': "export * as ui from './card';\n",
      'page.ts': `${IMPORT}import * as card from './card';
import * as lib from './lib';
export const a = tastyStatic(card.cardStyles, { width: '1x' });
export const b = tastyStatic(lib.ui.cardStyles, { width: '2x' });\n`,
    });
    const code = transform(dir, 'page.ts');

    expect(exported(code, 'a').styles).toMatchObject({ fill: '#white' });
    expect(exported(code, 'b').styles).toMatchObject({
      fill: '#white',
      width: '2x',
    });
  });

  it('evaluates a chain of bases across files, with their recipes', () => {
    const dir = project({
      'card.ts': `${IMPORT}export const cardStyles = tastyStatic({ recipe: 'surface', padding: '2x' });\n`,
      'wide.ts': `${IMPORT}import { cardStyles } from './card';
export const wideCard = tastyStatic(cardStyles, { width: '100%' });\n`,
      'wider.ts': `${IMPORT}import { wideCard } from './wide';
export const widerCard = tastyStatic(wideCard, { width: '120%' });\n`,
    });
    const config = { recipes: { surface: { fill: '#surface', radius: '1r' } } };

    const wider = transform(dir, 'wider.ts', { config });
    const wide = transform(dir, 'wide.ts', { config });

    expect(exported(wider, 'widerCard').styles).toEqual({
      fill: '#surface',
      radius: '1r',
      padding: '2x',
      width: '120%',
    });
    expect(exported(wide, 'wideCard').styles).toMatchObject({
      fill: '#surface',
      width: '100%',
    });
  });

  it('removes with `null` what a base two or three files away has', () => {
    const extend = (file: string, name: string, styles: string) =>
      `${IMPORT}import { ${file}Styles } from './${file}';
export const ${name}Styles = tastyStatic(${file}Styles, ${styles});\n`;
    const dir = project({
      'card.ts': `${IMPORT}export const cardStyles = tastyStatic({
  recipe: 'surface', fill: '#own', padding: '2x', order: { _: 1, hovered: 2 },
  Title: { color: '#text', order: { _: 1, hovered: 2 } }, Icon: { color: '#text' },
});\n`,
      'wide.ts': extend(
        'card',
        'wide',
        `{ order: { pressed: 3 }, Title: { order: { pressed: 3 } }, Icon: { gap: '1x' } }`,
      ),
      'flat.ts': extend(
        'wide',
        'flat',
        `{ fill: null, order: { hovered: null }, Title: { color: null, order: { hovered: null } } }`,
      ),
      'last.ts': extend(
        'flat',
        'last',
        `{ padding: null, order: { focused: 4 }, Icon: null }`,
      ),
    });
    const config = { recipes: { surface: { fill: '#surface' } } };

    expect(
      exported(transform(dir, 'last.ts', { config }), 'lastStyles').styles,
    ).toEqual({
      fill: '#surface',
      order: { _: 1, pressed: 3, focused: 4 },
      Title: { order: { _: 1, pressed: 3 } },
    });
  });

  it('resolves recipes once, after the extension is merged', () => {
    const card = `export const card = tastyStatic({
  recipe: 'card', opacity: 1, Title: { recipe: 'off / card' },
});\n`;
    const extensions = [
      `{ recipe: 'card raised' }`,
      `{ recipe: 'raised' }`,
      `{ recipe: 'none' }`,
      `{ recipe: 'none / off', opacity: 0.8 }`,
      `{ opacity: null, Title: { recipe: 'card', fill: '#text' } }`,
    ];
    const calls = extensions
      .map((styles, i) => `export const s${i} = tastyStatic(card, ${styles});`)
      .concat(`export const s5 = tastyStatic(s1, { recipe: 'off' });`)
      .join('\n');
    const dir = project({
      'card.ts': IMPORT + card,
      'other-file.ts': `${IMPORT}import { card } from './card';\n${calls}`,
      'same-file.ts': IMPORT + card + calls,
    });
    const config = {
      recipes: {
        card: { fill: '#white', padding: '4x' },
        raised: { shadow: true, padding: '6x' },
        off: { opacity: 0.5 },
      },
    };
    const Title = { fill: '#white', padding: '4x', opacity: 0.5 };

    for (const mode of ['file', 'inject']) {
      for (const file of ['other-file.ts', 'same-file.ts']) {
        const code = transform(dir, file, { config, mode });
        const styles = extensions.map((_, i) => exported(code, `s${i}`).styles);

        expect([...styles, exported(code, 's5').styles]).toEqual([
          { fill: '#white', padding: '6x', shadow: true, opacity: 1, Title },
          { padding: '6x', shadow: true, opacity: 1, Title },
          { opacity: 1, Title },
          { opacity: 0.5, Title },
          {
            fill: '#white',
            padding: '4x',
            Title: { fill: '#text', padding: '4x' },
          },
          { opacity: 1, Title },
        ]);
      }
    }
  });

  it('reads TypeScript and TSX syntax in the base module', () => {
    const dir = project({
      'card.tsx': `${IMPORT}import type { StaticStyle } from '@tastyle/compiler/static';
interface Props { label: string }
export const Card = ({ label }: Props) => <div>{label}</div>;
const baseStyles = tastyStatic({ fill: '#white' }) satisfies StaticStyle;
export const cardStyles = baseStyles as StaticStyle;\n`,
      'wide.ts': `${IMPORT}import { cardStyles } from './card.js';
export const wideCard = tastyStatic(cardStyles, { width: '100%' });\n`,
    });

    expect(exported(transform(dir, 'wide.ts'), 'wideCard').styles).toEqual({
      fill: '#white',
      width: '100%',
    });
  });

  it('finds the call of a base by its import, not by its name', () => {
    const dir = project({
      'card.ts': `import { tastyStatic as css } from '@tastyle/compiler/static';
import * as T from '@tastyle/compiler/static';
const tastyStatic = (styles: object) => styles;
export const card = css({ padding: '1x' });
export const panel = T.tastyStatic(card, { gap: '1x' });
export const other = tastyStatic({ padding: '1x' });`,
      'page.ts': `${IMPORT}import { panel } from './card';
export const page = tastyStatic(panel, { fill: '#purple' });`,
      'wrong.ts': `${IMPORT}import { other } from './card';
export const wrong = tastyStatic(other, { fill: '#purple' });`,
    });

    expect(exported(transform(dir, 'page.ts'), 'page').styles).toEqual({
      padding: '1x',
      gap: '1x',
      fill: '#purple',
    });
    expect(() => transform(dir, 'wrong.ts')).toThrow(
      'A base must be a StaticStyle from tastyStatic() (',
    );
  });

  it('looks through types and parentheses, in a base and in the file', () => {
    const styles = `{
  padding: '1x' as const,
  gap: <string>'1x',
  zIndex: -(1 as number),
  color: { _: ('#white' satisfies string), hovered: ['#purple'!] } as const,
}`;
    const dir = project({
      'card.ts': `${IMPORT}export const card = tastyStatic(${styles} satisfies Styles);
export const panel = (tastyStatic((card as StaticStyle), <Styles>${styles})) as StaticStyle;`,
      'page.ts': `${IMPORT}import { panel } from './card';
export const page = tastyStatic(panel!, (${styles}) as const);
export const plain = tastyStatic(<Styles>${styles});
tastyStatic('.page' as string, ${styles} as const);`,
    });
    const expected = {
      padding: '1x',
      gap: '1x',
      zIndex: -1,
      color: { _: '#white', hovered: ['#purple'] },
    };

    for (const parserOpts of [{}, { createParenthesizedExpressions: true }]) {
      const code = transform(dir, 'page.ts', {}, parserOpts);

      expect(exported(code, 'page').styles).toEqual(expected);
      expect(exported(code, 'plain').styles).toEqual(expected);
      expect(code).not.toContain('tastyStatic');
    }
  });

  it('reads a base again once its file changes', () => {
    const dir = project({
      'card.ts': CARD,
      'wide.ts': `${IMPORT}import { cardStyles } from './card';
export const wideCard = tastyStatic(cardStyles, { width: '100%' });\n`,
    });

    expect(
      exported(transform(dir, 'wide.ts'), 'wideCard').styles,
    ).toMatchObject({ fill: '#white' });

    const card = path.join(dir, 'card.ts');
    fs.writeFileSync(card, CARD.replace('#white', '#black'));
    const later = new Date(Date.now() + 10_000);
    fs.utimesSync(card, later, later);

    expect(
      exported(transform(dir, 'wide.ts'), 'wideCard').styles,
    ).toMatchObject({ fill: '#black' });
  });

  it('works in inject mode', () => {
    const dir = project({
      'card.ts': CARD,
      'wide.ts': `${IMPORT}import { cardStyles } from './card';
export const wideCard = tastyStatic(cardStyles, { width: '100%' });\n`,
    });
    const code = transform(dir, 'wide.ts', { mode: 'inject' });

    expect(code).toContain('_$i(');
    expect(exported(code, 'wideCard').styles).toEqual({
      padding: '2x',
      fill: '#white',
      width: '100%',
    });
  });

  it.each([
    ['named', "import { cardStyles } from './card';", 'cardStyles'],
    ['namespace', "import * as ui from './card';", 'ui.cardStyles'],
  ])(
    'keeps the file of the base, which can have other rules, with a %s import',
    (_, statement, base) => {
      const dir = project({
        'card.ts': `${CARD}tastyStatic('.prose', { margin: '2x' });`,
        'wide.ts': `${IMPORT}${statement}
import './after';
export const a = tastyStatic(${base}, { width: '100%' });
export const b = tastyStatic(${base}, { width: '50%' });`,
      });
      // It drops the imports without a use.
      const { outputText } = ts.transpileModule(transform(dir, 'wide.ts'), {
        compilerOptions: { module: ts.ModuleKind.ESNext },
      });
      expect(outputText.match(/(?<=import .*)\.\/(card|after)/g)).toEqual([
        './card',
        './after',
      ]);
    },
  );

  describe('resolving the import', () => {
    it('follows tsconfig.json paths', () => {
      const dir = project({
        'tsconfig.json': JSON.stringify({
          compilerOptions: { paths: { '@/*': ['./src/*'] } },
        }),
        'src/components/card.ts': CARD,
        'src/pages/wide.ts': `${IMPORT}import { cardStyles } from '@/components/card';
export const wideCard = tastyStatic(cardStyles, { width: '100%' });\n`,
      });

      expect(
        exported(transform(dir, 'src/pages/wide.ts'), 'wideCard').styles,
      ).toMatchObject({ fill: '#white', width: '100%' });
    });

    it('asks the resolve option first', () => {
      const dir = project({
        'src/card.ts': CARD,
        'src/wide.ts': `${IMPORT}import { cardStyles } from '~/card';
export const wideCard = tastyStatic(cardStyles, { width: '100%' });\n`,
      });
      const resolve = (source: string) =>
        source.startsWith('~/') ? path.join(dir, 'src', source.slice(2)) : null;

      expect(
        exported(transform(dir, 'src/wide.ts', { resolve }), 'wideCard').styles,
      ).toMatchObject({ fill: '#white', width: '100%' });
    });

    it('reads a StaticStyle a package ships compiled, in file and inject mode', () => {
      const dir = project({
        'node_modules/@acme/ui/package.json': JSON.stringify({
          name: '@acme/ui',
          exports: {
            '.': {
              types: './dist/index.d.ts',
              import: './dist/index.js',
            },
          },
        }),
        'node_modules/@acme/ui/dist/index.d.ts':
          'export declare const card: unknown;\n',
        'node_modules/@acme/ui/dist/index.js': `import { injectCSS as _$i } from '@tastyle/compiler/static/inject';
export const card = { className: "ts1", styles: { fill: "#white", padding: -1 }, toString() { return this.className; } };
export const button = (_$i(".ts2{}"), { className: "ts2", styles: { fill: "#purple", Icon: { color: "#white" } }, toString() { return this.className; } });\n`,
        'page.ts': `${IMPORT}import { card, button } from '@acme/ui';
export const pageCard = tastyStatic(card, { width: '100%' });
export const pageButton = tastyStatic(button, { Icon: { opacity: 0.5 } });\n`,
      });
      const code = transform(dir, 'page.ts');

      expect(exported(code, 'pageCard').styles).toEqual({
        fill: '#white',
        padding: -1,
        width: '100%',
      });
      expect(exported(code, 'pageButton').styles).toEqual({
        fill: '#purple',
        Icon: { color: '#white', opacity: 0.5 },
      });
    });
  });

  describe('fails the same way every time', () => {
    function transformError(
      files: Record<string, string>,
      name: string,
      options: Record<string, unknown> = {},
    ): string {
      const dir = project(files);

      try {
        transform(dir, name, options);
      } catch (error) {
        return (error as Error).message;
      }

      throw new Error(`Expected ${name} to fail`);
    }

    it('names the limit when an import cannot be resolved', () => {
      const message = transformError(
        {
          'wide.ts': `${IMPORT}import { cardStyles } from '~/card';
export const wideCard = tastyStatic(cardStyles, { width: '100%' });\n`,
        },
        'wide.ts',
      );

      expect(message).toContain(
        "Cannot resolve '~/card', imported as base StaticStyle 'cardStyles'.",
      );
      expect(message).toContain('give it a `resolve` option');
    });

    it('reports an export the module does not have', () => {
      const message = transformError(
        {
          'card.ts': CARD,
          'wide.ts': `${IMPORT}import { cardStyle } from './card';
export const wideCard = tastyStatic(cardStyle, { width: '100%' });\n`,
        },
        'wide.ts',
      );

      expect(message).toMatch(
        /card\.ts does not export 'cardStyle' \(.*wide\.ts:2:10\)/,
      );
    });

    it('reports a base that is not a StaticStyle', () => {
      const message = transformError(
        {
          'card.ts': 'export const cardStyles = { fill: "#white" };\n',
          'wide.ts': `${IMPORT}import { cardStyles } from './card';
export const wideCard = tastyStatic(cardStyles, { width: '100%' });\n`,
        },
        'wide.ts',
      );

      expect(message).toMatch(
        /A base must be a StaticStyle from tastyStatic\(\) \(.*card\.ts:1:27\)/,
      );
    });

    it('points at a dynamic value in the base module', () => {
      const message = transformError(
        {
          'card.ts': `${IMPORT}const gap = '2x';
export const cardStyles = tastyStatic({ padding: gap });\n`,
          'wide.ts': `${IMPORT}import { cardStyles } from './card';
export const wideCard = tastyStatic(cardStyles, { width: '100%' });\n`,
        },
        'wide.ts',
      );

      expect(message).toMatch(
        /Dynamic expressions are not supported in tastyStatic\(\) - got Identifier\. All values must be static literals\. \(.*card\.ts:3:50\)/,
      );
    });

    it('reports a base that extends itself through another file', () => {
      const message = transformError(
        {
          'a.ts': `${IMPORT}import { b } from './b';
export const a = tastyStatic(b, { width: '1x' });\n`,
          'b.ts': `${IMPORT}import { a } from './a';
export const b = tastyStatic(a, { width: '2x' });\n`,
        },
        'a.ts',
      );

      expect(message).toContain("Base StaticStyle 'b' extends itself");
    });

    it('reports a name that is neither defined nor imported', () => {
      const message = transformError(
        {
          'wide.ts': `${IMPORT}export const wideCard = tastyStatic(cardStyles, { width: '100%' });\n`,
        },
        'wide.ts',
      );

      expect(message).toContain(
        "Cannot find base StaticStyle 'cardStyles': it is neither defined in this file nor imported into it",
      );
    });

    it('reports a type-only import', () => {
      const message = transformError(
        {
          'card.ts': CARD,
          'wide.ts': `${IMPORT}import type { cardStyles } from './card';
export const wideCard = tastyStatic(cardStyles, { width: '100%' });\n`,
        },
        'wide.ts',
      );

      expect(message).toContain("'cardStyles' is a type-only import");
    });
  });
});

describe('tastyStatic(base, styles) with a base in the same file', () => {
  const dirs: string[] = [];

  afterEach(() => {
    clearWriterCache();

    for (const dir of dirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function compile(code: string): string {
    const dir = createProject({ 'card.ts': code });
    dirs.push(dir);
    return transform(dir, 'card.ts');
  }

  it('uses the base in scope, not a same-named one in another scope', () => {
    const code = compile(`${IMPORT}const base = tastyStatic({ fill: '#outer' });
function make() {
  const base = tastyStatic({ fill: '#inner' });
  return tastyStatic(base, { width: '1x' });
}
export const outer = tastyStatic(base, { width: '2x' });\n`);

    expect(exported(code, 'outer').styles).toEqual({
      fill: '#outer',
      width: '2x',
    });
    expect(code).toContain('"#inner"');
  });

  it('finds a base declared after the function that extends it', () => {
    const code = compile(`${IMPORT}export function make() {
  return tastyStatic(base, { width: '1x' });
}
const base = tastyStatic({ fill: '#white' });
export const alias = base;
export const twice = tastyStatic(alias, { width: '2x' });\n`);

    expect(code).not.toContain('tastyStatic');
    expect(exported(code, 'twice').styles).toEqual({
      fill: '#white',
      width: '2x',
    });
  });

  it('reports a parameter used as a base', () => {
    expect(() =>
      compile(`${IMPORT}export function make(base) {
  return tastyStatic(base, { width: '1x' });
}\n`),
    ).toThrow("'base' is a parameter, not a StaticStyle");
  });
});

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { transformSync } from '@babel/core';
import type { NodePath } from '@babel/core';
import * as t from '@babel/types';

import { computeStylesWith } from '@tastyle/core/src/compute-styles';
import { configure, resetConfig } from '@tastyle/core/src/config';
import { DEFAULT_PROPERTIES } from '@tastyle/core/src/properties/defaults';
import { createServerStyleCollector } from '@tastyle/core/src/ssr/collector';
import {
  factorsIn,
  functionCalls,
  functionConfig,
  growing,
} from '@tastyle/core/src/test/function-cases';

import babelPlugin from './babel';
import type { TastyZeroBabelOptions, TastyZeroConfig } from './babel';
import {
  configure as configureZeroApi,
  resetConfig as resetZeroApi,
} from './index';
import { clearWriterCache } from './writer-cache';

/** Configure the shared engine the way the programmatic `/zero` API does. */
function configureZeroElsewhere(): void {
  configureZeroApi({ units: { u: '100px' } });
  resetZeroApi();
}

function createTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'tasty-babel-test-'));
}

function transformCode(
  code: string,
  pluginOptions: Record<string, unknown> = {},
  filename = 'test.tsx',
  caller?: string,
): string | null | undefined {
  const result = transformSync(code, {
    filename,
    caller: caller ? { name: caller } : undefined,
    plugins: [[babelPlugin, pluginOptions]],
    parserOpts: {
      plugins: ['typescript', 'jsx'],
    },
    babelrc: false,
    configFile: false,
  });

  return result?.code;
}

describe('babel plugin', () => {
  it('fails on the static import of Tasty 3', () => {
    expect(() =>
      transformCode(`import { tastyStatic } from '@tenphi/tasty/static';`, {
        mode: 'inject',
      }),
    ).toThrow("Import tastyStatic from '@tastyle/compiler/static'.");
  });

  it('fails on an empty selector', () => {
    expect(() =>
      transformCode(
        `import { tastyStatic } from '@tastyle/compiler/static';
tastyStatic(' ', { padding: '1x' });`,
        { mode: 'inject' },
      ),
    ).toThrow('tastyStatic() got an empty selector');
  });

  it('fails on a computed key, and does not take its name for the key', () => {
    expect(() =>
      transformCode(
        `import { tastyStatic } from '@tastyle/compiler/static';
const name = 'padding';
tastyStatic({ [name]: '1x' });`,
        { mode: 'inject' },
      ),
    ).toThrow('Dynamic property keys are not supported in tastyStatic()');
  });

  it.each([
    ['a variable', 'gap: GAP,'],
    ['a spread', '...BASE,'],
    ['a call', 'gap: gap(2),'],
    ['a template', 'gap: `${GAP}x`,'],
    ['a computed key', '[GAP]: 0,'],
  ])('points at %s that is not static, not at the call', (_, line) => {
    const code = `import { tastyStatic } from '@tastyle/compiler/static';
export const card = tastyStatic({
  padding: '2x',
  Title: {
    preset: 'h1',
    ${line}
  },
});`;
    expect(() => transformCode(code, { mode: 'inject' })).toThrow(
      `> 6 |     ${line}\n`,
    );
  });

  it.each(functionCalls)(
    'gives each call the function that it defines, for %s',
    (_, value) => {
      const [double, triple] = [2, 3].map((factor) => {
        const code = transformCode(
          `import { tastyStatic } from '@tastyle/compiler/static';
export const box = tastyStatic(${JSON.stringify(growing(value, factor))});`,
          { mode: 'inject', config: functionConfig },
        )!;
        const className = /className: "([^"]+)"/.exec(code)![1];
        return { className, factors: factorsIn(code, className) };
      });

      expect(double.factors).toEqual(['2', '2']);
      expect(triple.factors).toEqual(['3', '3']);
      expect(triple.className).not.toBe(double.className);
    },
  );

  describe('finding the calls', () => {
    const ENTRY = '@tastyle/compiler/static';
    const COMPILED = 'className: "tsadbd8e6c"';
    const STYLES = `{ padding: '1x' }`;
    let output: string;

    /** The code after the plugin, with the import of the CSS as `out.css`. */
    const compile = (code: string, options: Record<string, unknown> = {}) =>
      transformCode(code, { output, ...options })!.replace(
        /import "[^"]*out\.css"/g,
        'import "out.css"',
      );

    beforeEach(() => {
      output = path.join(createTempDir(), 'out.css');
    });

    afterEach(() => {
      clearWriterCache();
      resetConfig();
      fs.rmSync(path.dirname(output), { recursive: true, force: true });
    });

    it.each([
      ['another name', `import { tastyStatic as css } from '${ENTRY}'`, 'css'],
      ['a namespace', `import * as T from '${ENTRY}'`, 'T.tastyStatic'],
      [
        'a string name',
        `import { "tastyStatic" as css } from '${ENTRY}'`,
        'css',
      ],
    ])('compiles a call by %s', (_, declaration, callee) => {
      const code = `${declaration};
const base = ${callee}(${STYLES});
export function get() {
  return ${callee}(base, { padding: '1x' });
}`;

      for (const options of [
        {},
        { injectImport: false },
        { mode: 'inject' as const },
      ]) {
        const result = compile(code, options);

        expect(result.split(COMPILED)).toHaveLength(3);
        expect(result).not.toContain(`${callee}(`);
        expect(result).not.toContain(ENTRY + '"');
      }
    });

    it('compiles a call above the import', () => {
      const result = compile(
        `export const a = css(${STYLES});
import { tastyStatic as css } from '${ENTRY}';`,
      );

      expect(result).toContain(COMPILED);
      expect(result.match(/import "out\.css"/g)).toHaveLength(1);
    });

    it('compiles a call of a re-export, and adds the import it needs', () => {
      const code = `import { tastyStatic, gap } from './tasty/static';
import { ui } from './ui';
export const a = [tastyStatic(${STYLES}), ui.tastyStatic(${STYLES}), gap];`;
      const result = compile(code);

      expect(result.split(COMPILED)).toHaveLength(3);
      expect(result.match(/import "out\.css"/g)).toHaveLength(1);
      expect(result).toContain("from './tasty/static'");
      expect(compile(code, { mode: 'inject' })).toContain(
        'import { injectCSS as _$i }',
      );
      expect(compile(code, { injectImport: false })).not.toContain('out.css');
    });

    // `.styles/out.css` would be the name of a package.
    it.each([
      ['src/.styles/out.css', './.styles/out.css'],
      ['src/out.css', './out.css'],
      ['.styles/out.css', '../.styles/out.css'],
      ['../out.css', '../../out.css'],
    ])('imports %s from a module in src', (file, expected) => {
      const root = path.join(path.dirname(output), 'app');
      const result = transformCode(
        `import { tastyStatic } from '${ENTRY}';
export const a = tastyStatic(${STYLES});`,
        {
          output: path.join(root, file),
        },
        path.join(root, 'src/App.tsx'),
      );

      expect(result).toContain(`import "${expected}"`);
    });

    it('leaves a module alone that passes on what another one re-exports', () => {
      const code = `import { tastyStatic } from './tasty';
export { tastyStatic };`;

      expect(compile(code)).toBe(code);
    });

    it('imports the output once for several imports', () => {
      const result = compile(
        `import { tastyStatic } from '${ENTRY}';
import type { StaticStyle } from '${ENTRY}';
export const a: StaticStyle = tastyStatic(${STYLES});`,
        { mode: 'inject' },
      );

      expect(result.match(/injectCSS as _\$i/g)).toHaveLength(1);
    });

    it('compiles a call that has no import', () => {
      for (const start of [
        '',
        `const { tastyStatic } = require('${ENTRY}');`,
        `const tastyStatic = require('${ENTRY}').tastyStatic;`,
      ]) {
        const code = `${start}
module.exports = tastyStatic(${STYLES});`;

        expect(compile(code)).toContain(COMPILED);
        expect(compile(code)).not.toContain('out.css');
        expect(compile(code, { mode: 'inject' })).toContain('injectCSS as _$i');
      }
    });

    it('leaves another function with the name alone', () => {
      for (const code of [
        `const tastyStatic = (styles) => styles;
export const a = tastyStatic(${STYLES});`,
        `function tastyStatic(styles) {}
tastyStatic(${STYLES});`,
        `import { tastyStatic } from '${ENTRY}';
export const get = (tastyStatic) => tastyStatic(${STYLES});`,
        `export const get = ({ tastyStatic }) => tastyStatic(${STYLES});`,
      ]) {
        expect(compile(code)).not.toContain('className');
      }
    });

    it('allows the types of the import', () => {
      const code = `import * as T from '${ENTRY}';
import { tastyStatic, StaticStyle } from '${ENTRY}';
interface Props extends T.StaticStyle, StaticStyle {}
class Card implements T.StaticStyle {}
export const get: typeof tastyStatic | typeof T.tastyStatic = null!;`;

      expect(() => compile(code)).not.toThrow();
    });

    it.each([
      ['a variable', 'const css = tastyStatic;'],
      ['an argument', 'wrap(tastyStatic);'],
      ['a method', `tastyStatic.call(null, ${STYLES});`],
      ['a cast', `(tastyStatic as any)(${STYLES});`],
      ['an export', 'export { tastyStatic };'],
      ['a part of a namespace', 'const { tastyStatic: css } = T;'],
    ])('fails when tastyStatic is %s', (_, use) => {
      const code = `import { tastyStatic } from '${ENTRY}';
import * as T from '${ENTRY}';
${use}`;

      expect(() => compile(code)).toThrow('tastyStatic can only be called');
    });

    it('fails on a re-export under another name', () => {
      expect(() =>
        compile(`export { tastyStatic as css } from '${ENTRY}';`),
      ).toThrow('Re-export tastyStatic under its own name');
      expect(compile(`export { tastyStatic } from '${ENTRY}';`)).toContain(
        'export { tastyStatic }',
      );
    });
  });

  describe('inject mode', () => {
    let tempDir: string;

    beforeEach(() => {
      tempDir = createTempDir();
    });

    afterEach(() => {
      clearWriterCache();
      resetConfig();
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('should rewrite import to @tastyle/compiler/static/inject', () => {
      const outputPath = path.join(tempDir, 'output.css');

      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

const button = tastyStatic({
  display: 'block',
});
`;

      const result = transformCode(code, {
        output: outputPath,
        mode: 'inject',
      });

      expect(result).toContain('@tastyle/compiler/static/inject');
      expect(result).toContain('injectCSS as _$i');
      expect(result).not.toContain("'@tastyle/compiler/static'");
    });

    it('should embed CSS inline for styles mode', () => {
      const outputPath = path.join(tempDir, 'output.css');

      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

const button = tastyStatic({
  display: 'block',
});
`;

      const result = transformCode(code, {
        output: outputPath,
        mode: 'inject',
      });

      expect(result).toContain('_$i(');
      expect(result).toContain('display');
      expect(result).toContain('block');
      expect(result).toContain('className');
      // Should not write CSS file
      expect(fs.existsSync(outputPath)).toBe(false);
    });

    it('should keep negative numbers in the emitted styles object', () => {
      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

const layer = tastyStatic({
  zIndex: -1,
  order: -2,
});
`;

      const result = transformCode(code, {
        output: path.join(tempDir, 'output.css'),
        mode: 'inject',
      });

      expect(result).toContain('zIndex: -1');
      expect(result).toContain('order: -2');
    });

    it('should handle selector mode with inject call', () => {
      const outputPath = path.join(tempDir, 'output.css');

      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

tastyStatic('body', {
  margin: 0,
  padding: 0,
});
`;

      const result = transformCode(code, {
        output: outputPath,
        mode: 'inject',
      });

      expect(result).toContain('_$i(');
      expect(result).toContain('_$i("body {');
      expect(result).toContain('margin');
      expect(result).toContain('padding');
      expect(result).not.toContain('tastyStatic');
    });

    it('reads a state that is undefined, null or false as at run time', () => {
      const css = (first: string, second = '{ _: 1 }') =>
        transformCode(
          `
import { tastyStatic } from '@tastyle/compiler/static';
const base = tastyStatic({ order: ${first} });
export const extended = tastyStatic(base, { order: ${second} });
`,
          { output: path.join(tempDir, 'output.css'), mode: 'inject' },
        )
          .match(/_\$i\(".*?"/g)!
          .join('\n');

      const plain = css('{ _: 1, pressed: 2 }');
      expect(css('{ _: 1, hovered: undefined, pressed: 2 }')).toBe(plain);
      expect(css('{ _: 1, hovered: 3, pressed: 2 }', '{ hovered: null }')).toBe(
        css('{ _: 1, hovered: 3, pressed: 2 }', '{ _: 1, pressed: 2 }'),
      );
      expect(css('{ _: 1, hovered: false }')).toContain(
        ':where(:not([data-hovered]))',
      );
    });

    it('should handle extension mode with inject call', () => {
      const outputPath = path.join(tempDir, 'output.css');

      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

const base = tastyStatic({
  display: 'flex',
});

const extended = tastyStatic(base, {
  gap: '8px',
});
`;

      const result = transformCode(code, {
        output: outputPath,
        mode: 'inject',
      });

      expect(result).toContain('_$i(');
      expect(result).toContain('className');
      expect(result).toContain('display');
      expect(result).toContain('flex');
      expect(result).toContain('gap');
      expect(result).not.toContain('tastyStatic');
    });

    it('should inject token CSS when tokens are configured', () => {
      const outputPath = path.join(tempDir, 'output.css');

      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

const button = tastyStatic({
  display: 'block',
});
`;

      const result = transformCode(code, {
        output: outputPath,
        mode: 'inject',
        config: {
          tokens: {
            $gap: '16px',
          },
        },
      });

      expect(result).toContain('_$i(":root ');
      expect(result).toContain('--gap');
    });

    it('should not inject token CSS when no tokens configured', () => {
      const outputPath = path.join(tempDir, 'output.css');

      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

const button = tastyStatic({
  display: 'block',
});
`;

      const result = transformCode(code, {
        output: outputPath,
        mode: 'inject',
      });

      expect(result).not.toContain('":root"');
    });

    it('writes the CSS of the config for an import without a call', () => {
      const compile = (code: string) =>
        transformCode(code, {
          mode: 'inject',
          config: { globalStyles: { body: { margin: '5px' } } },
        })!;

      const result = compile(
        `import '@tastyle/compiler/static';\nimport './app';`,
      );
      expect(result.match(/margin: 5px/g)).toHaveLength(1);
      expect(result.indexOf('./app')).toBeLessThan(result.indexOf('_$i("'));

      const types = `import type { StaticStyle } from '@tastyle/compiler/static';`;
      expect(compile(types)).toBe(types);
    });

    it('writes every call before a plugin for CommonJS renames the import', () => {
      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

export const button = tastyStatic({ display: 'block' });
`;
      // What such a plugin does with the references to an import
      const commonjs = {
        visitor: {
          Program: {
            exit(program: NodePath<t.Program>) {
              program.traverse({
                ReferencedIdentifier(path: NodePath) {
                  if (path.isIdentifier({ name: '_$i' })) {
                    path.replaceWith(t.identifier('_injectCSS'));
                  }
                },
              } as object);
            },
          },
        },
      };

      const result = transformSync(code, {
        filename: 'test.js',
        plugins: [
          commonjs,
          [
            babelPlugin,
            { mode: 'inject', config: { tokens: { $gap: '16px' } } },
          ],
        ],
        babelrc: false,
        configFile: false,
      })!.code;

      expect(result).toContain('_injectCSS("@property ');
      expect(result).toContain('_injectCSS(":root ');
      expect(result).not.toContain('_$i(');
    });

    it('should not write CSS file in inject mode', () => {
      const outputPath = path.join(tempDir, 'output.css');

      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

const button = tastyStatic({
  display: 'block',
});
`;

      transformCode(code, {
        output: outputPath,
        mode: 'inject',
      });

      expect(fs.existsSync(outputPath)).toBe(false);
    });
  });

  describe('configFile option', () => {
    let tempDir: string;

    beforeEach(() => {
      tempDir = createTempDir();
    });

    afterEach(() => {
      clearWriterCache();
      resetConfig();
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('should load config from configFile path', () => {
      const configPath = path.join(tempDir, 'tasty-zero.config.ts');
      const outputPath = path.join(tempDir, 'output.css');

      fs.writeFileSync(
        configPath,
        `export default {
  states: {
    '@mobile': '@media (max-width: 767px)',
  },
};
`,
      );

      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

const button = tastyStatic({
  display: 'block',
});
`;

      const result = transformCode(code, {
        output: outputPath,
        configFile: configPath,
      });

      expect(result).toBeDefined();
      expect(result).not.toContain('tastyStatic');
      expect(result).not.toContain('@tastyle/compiler/static');
      expect(result).toContain('className');

      expect(fs.existsSync(outputPath)).toBe(true);
      const css = fs.readFileSync(outputPath, 'utf-8');
      expect(css).toContain('display');
      expect(css).toContain('block');
    });

    it('should animate camelCase and stepped local keyframes under their hashed names', () => {
      const outputPath = path.join(tempDir, 'output.css');

      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

const card = tastyStatic({
  animation: 'fadeIn 1s, 2s steps(4, end) spin',
  '@keyframes': {
    fadeIn: { from: { opacity: 0 }, to: { opacity: 1 } },
    spin: { from: { opacity: 0.5 }, to: { opacity: 1 } },
  },
});
`;

      transformCode(code, { output: outputPath });

      const css = fs.readFileSync(outputPath, 'utf-8');
      const names = [...css.matchAll(/@keyframes (tskf[a-f0-9]+)/g)].map(
        (m) => m[1],
      );

      expect(names).toHaveLength(2);
      expect(css).toContain(
        `animation: ${names[0]} 1s, 2s steps(4, end) ${names[1]};`,
      );
    });

    it('should give another class to other keyframes with the same name', () => {
      const outputPath = path.join(tempDir, 'output.css');

      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

const base = tastyStatic({
  color: 'red',
  animation: 'fade 1s',
  '@keyframes': { fade: { from: { opacity: 0.1 } } },
});
const other = tastyStatic({
  color: 'red',
  animation: 'fade 1s',
  '@keyframes': { fade: { from: { opacity: 0.2 } } },
});
const extended = tastyStatic(base, {
  '@keyframes': { fade: { from: { opacity: 0.3 } } },
});
`;

      const result = transformCode(code, { output: outputPath });
      const css = fs.readFileSync(outputPath, 'utf-8');

      const elements = [...result!.matchAll(/className: "(\S+) (\S+)"/g)];
      const keyframes = elements.map(([, , animated]) => {
        const name = css.match(
          new RegExp(`\\.${animated} \\{ animation: (\\S+) 1s;`),
        )?.[1];
        return css.match(new RegExp(`@keyframes ${name} (.*)`))?.[1];
      });

      expect(keyframes).toEqual([
        '{ from { opacity: 0.1 } }',
        '{ from { opacity: 0.2 } }',
        '{ from { opacity: 0.3 } }',
      ]);
      // The class of the other styles is the same.
      expect(new Set(elements.map(([, color]) => color)).size).toBe(1);
    });

    it('should prefer config over configFile when both are set', () => {
      const configPath = path.join(tempDir, 'tasty-zero.config.ts');
      const outputPath = path.join(tempDir, 'output.css');

      fs.writeFileSync(configPath, `export default { devMode: true };`);

      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

const button = tastyStatic({
  display: 'flex',
});
`;

      const result = transformCode(code, {
        output: outputPath,
        config: { devMode: false },
        configFile: configPath,
      });

      expect(result).toBeDefined();
      expect(result).toContain('className');

      const css = fs.readFileSync(outputPath, 'utf-8');
      expect(css).not.toContain('/* from:');
    });

    it('should normalize plugin config with direct config taking precedence', () => {
      const outputPath = path.join(tempDir, 'output.css');
      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

const card = tastyStatic({
  recipe: 'card',
  animation: 'fade 1s',
});
`;

      transformCode(code, {
        output: outputPath,
        config: {
          plugins: [
            {
              name: 'theme',
              tokens: { $space: '4px' },
              recipes: { card: { padding: '$space' } },
              keyframes: {
                fade: { from: { opacity: 0 }, to: { opacity: 1 } },
              },
              fontFaces: {
                Brand: { src: 'url("brand.woff2")' },
              },
              counterStyles: {
                marks: { system: 'cyclic', symbols: '"x"' },
              },
              functions: {
                $$negative: { args: ['$value'], result: '(-1 * $value)' },
              },
              globalStyles: { body: { color: 'blue', margin: 0 } },
            },
          ],
          tokens: { $space: '8px' },
          globalStyles: { body: { color: 'red' } },
        },
      });

      const css = fs.readFileSync(outputPath, 'utf-8');
      expect(css).toContain('--space: 8px');
      expect(css).toContain('padding: var(--space)');
      expect(css).toContain('@keyframes tskf');
      expect(css).toContain('@font-face');
      expect(css).toContain('@counter-style marks');
      expect(css).toContain('@function --negative');
      expect(css).toContain('body { color: red;');
      expect(css).toContain('margin: 0px; }');
    });

    it('should include configFile in cache invalidation deps', () => {
      const configPath = path.join(tempDir, 'tasty-zero.config.ts');
      const outputPath1 = path.join(tempDir, 'output1.css');
      const outputPath2 = path.join(tempDir, 'output2.css');

      fs.writeFileSync(configPath, `export default {};`);

      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

const button = tastyStatic({
  display: 'block',
});
`;

      const result1 = transformCode(code, {
        output: outputPath1,
        configFile: configPath,
      });

      expect(result1).toContain('className');

      fs.writeFileSync(configPath, `export default { devMode: true };`);

      const result2 = transformCode(code, {
        output: outputPath2,
        configFile: configPath,
      });

      expect(result2).toContain('className');
    });

    it('should read a changed config file with the same options object', () => {
      const configFile = path.join(tempDir, 'tasty-zero.config.ts');
      const output = path.join(tempDir, 'output.css');
      const code = `import { tastyStatic } from '@tastyle/compiler/static';
const card = tastyStatic({ width: '1u' });`;
      // Loaders pass one object for all files, and Babel keeps the plugin by it.
      const options = { output, configFile };
      const compile = (size: string) => {
        fs.writeFileSync(
          configFile,
          `export default { units: { u: '${size}' } };`,
        );
        transformCode(code, options);
        return fs.readFileSync(output, 'utf8');
      };

      expect(compile('10px')).toContain('width: 10px');
      expect(compile('7.5px')).toContain('width: 7.5px');
    });

    it('should work without configFile (fallback to empty config)', () => {
      const outputPath = path.join(tempDir, 'output.css');

      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

const button = tastyStatic({
  display: 'block',
});
`;

      const result = transformCode(code, {
        output: outputPath,
      });

      expect(result).toBeDefined();
      expect(result).not.toContain('tastyStatic');
      expect(result).toContain('className');
    });

    it('should use devMode from configFile for source comments', () => {
      const configPath = path.join(tempDir, 'tasty-zero.config.ts');
      const outputPath = path.join(tempDir, 'output.css');

      fs.writeFileSync(configPath, `export default { devMode: true };`);

      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

const button = tastyStatic({
  display: 'block',
});
`;

      const result = transformCode(code, {
        output: outputPath,
        configFile: configPath,
      });

      expect(result).toContain('className');

      const css = fs.readFileSync(outputPath, 'utf-8');
      expect(css).toContain('/* from:');
    });

    it('should accumulate CSS from multiple files compiled to the same output', () => {
      const outputPath = path.join(tempDir, 'output.css');

      const fileA = `
import { tastyStatic } from '@tastyle/compiler/static';

tastyStatic('body', {
  margin: 0,
  padding: 0,
});
`;

      const fileB = `
import { tastyStatic } from '@tastyle/compiler/static';

const card = tastyStatic({
  display: 'flex',
  gap: '8px',
});
`;

      const fileC = `
// A file with no tastyStatic calls
export const x = 1;
`;

      transformCode(fileA, { output: outputPath });
      transformCode(fileB, { output: outputPath });
      transformCode(fileC, { output: outputPath });

      expect(fs.existsSync(outputPath)).toBe(true);
      const css = fs.readFileSync(outputPath, 'utf-8');

      // CSS from file A (selector mode)
      expect(css).toContain('body');
      expect(css).toContain('margin');
      expect(css).toContain('padding');

      // CSS from file B (styles mode)
      expect(css).toContain('display');
      expect(css).toContain('flex');
      expect(css).toContain('gap');
    });

    it('should reset writer when config changes', () => {
      const configPath = path.join(tempDir, 'tasty-zero.config.ts');
      const outputPath = path.join(tempDir, 'output.css');

      fs.writeFileSync(configPath, `export default {};`);

      const codeA = `
import { tastyStatic } from '@tastyle/compiler/static';

tastyStatic('body', { display: 'block' });
`;

      transformCode(codeA, {
        output: outputPath,
        configFile: configPath,
      });

      const css1 = fs.readFileSync(outputPath, 'utf-8');
      expect(css1).toContain('display');

      // Simulate config change by touching the file
      const now = new Date();
      fs.utimesSync(configPath, now, now);

      fs.writeFileSync(
        configPath,
        `export default { tokens: { '$gap': '16px' } };`,
      );

      const codeB = `
import { tastyStatic } from '@tastyle/compiler/static';

tastyStatic('html', { margin: 0 });
`;

      transformCode(codeB, {
        output: outputPath,
        configFile: configPath,
      });

      const css2 = fs.readFileSync(outputPath, 'utf-8');
      // After config change, old CSS from file A is gone (writer was reset)
      expect(css2).not.toContain('display');
      // New file B CSS is present
      expect(css2).toContain('margin');
      // New token from updated config is present
      expect(css2).toContain('--gap');
    });
  });
  describe('one CSS file for all modules', () => {
    const CARD = `import { tastyStatic } from '@tastyle/compiler/static';
const card = tastyStatic({ padding: '1x' });`;
    let output: string;

    beforeEach(() => {
      output = path.join(createTempDir(), 'out.css');
      vi.spyOn(console, 'warn').mockReturnValue();
    });

    afterEach(() => {
      vi.restoreAllMocks();
      clearWriterCache();
      fs.rmSync(path.dirname(output), { recursive: true, force: true });
    });

    it.each([undefined, 'babel-loader'])(
      'warns once that a bundler reads it too early, with the caller %s',
      (caller) => {
        transformCode(CARD, { output }, 'a.tsx', caller);
        transformCode(CARD, { output }, 'a.tsx', caller);
        expect(console.warn).not.toHaveBeenCalled();

        transformCode(CARD, { output }, 'b.tsx', caller);
        transformCode(CARD, { output }, 'c.tsx', caller);
        expect(console.warn).toHaveBeenCalledExactlyOnceWith(
          expect.stringMatching(/tastyVite\(\).*`mode: 'inject'`/),
        );
      },
    );

    it.each([
      ['no import', { injectImport: false }, undefined],
      ['inject mode', { mode: 'inject' }, undefined],
      ['a tool that does not bundle', {}, '@babel/cli'],
    ])('says nothing with %s', (_, options, caller) => {
      for (const file of ['a.tsx', 'b.tsx'])
        transformCode(CARD, { output, ...options }, file, caller);
      expect(console.warn).not.toHaveBeenCalled();
    });
  });

  describe('an inline config', () => {
    const CARD = `import { tastyStatic } from '@tastyle/compiler/static';
const card = tastyStatic({ width: '1u' });`;
    const BUTTON = `import { tastyStatic } from '@tastyle/compiler/static';
const button = tastyStatic({ padding: '1u' });`;
    let output: string;

    beforeEach(() => {
      output = path.join(createTempDir(), 'out.css');
    });

    afterEach(() => {
      clearWriterCache();
      fs.rmSync(path.dirname(output), { recursive: true, force: true });
    });

    const compile = (code: string, options: Record<string, unknown>) => {
      const result = transformCode(
        code,
        { output, ...options },
        `${code.length}.tsx`,
      );
      return options.mode === 'inject'
        ? result!
        : fs.readFileSync(output, 'utf8');
    };

    it.each(['file', 'inject'])(
      'is read again when it changes, in %s mode',
      (mode) => {
        const make = (size: string, token: string) => ({
          mode,
          config: { units: { u: size }, tokens: { [token]: 'red' } },
        });
        expect(compile(CARD, make('10px', '#one'))).toContain('width: 10px');

        const css = compile(CARD, make('77px', '#two'));
        expect(css).toContain('width: 77px');
        expect(css).toContain('--two-color: red');
        expect(css).not.toContain('--one-color');
      },
    );

    it.each(['file', 'inject'])(
      'is read again when only a value that its function uses changes, in %s mode',
      (mode) => {
        const make = (base: number) => ({
          mode,
          config: { units: { u: (n: number) => `${n * base}px` } },
        });
        expect(compile(CARD, make(8))).toContain('width: 8px');

        const css = compile(CARD, make(4));
        expect(css).toContain('width: 4px');
        expect(css).not.toContain('width: 8px');
      },
    );

    it('is not that of another package, with equal functions in inject mode', () => {
      const [one, two] = [8, 4].map((base) => ({
        mode: 'inject',
        config: { units: { u: (n: number) => `${n * base}px` } },
      }));
      const compiled = [one, two, one].map((options) => compile(CARD, options));
      expect(compiled.map((code) => /width: \w+/.exec(code)![0])).toEqual([
        'width: 8px',
        'width: 4px',
        'width: 8px',
      ]);
    });

    it('is read again when a function returns another one', () => {
      let size = '10px';
      const make = () => ({ config: () => ({ units: { u: size } }) });
      compile(CARD, make());
      size = '77px';
      expect(compile(CARD, make())).toContain('width: 77px');
    });

    // A bundler can make the options again for each file, or read its own
    // configuration twice.
    it('keeps the CSS of the other files when it is equal', () => {
      const make = () => ({
        config: {
          units: { u: '10px' },
          handlers: {
            size: ({ size }: { size?: string }) => ({ width: size }),
          },
        },
      });

      compile(CARD, make());
      const css = compile(BUTTON, make());
      expect(css).toContain('width: 10px');
      expect(css).toContain('padding: 10px');

      const config = vi.fn(() => make().config);
      compile(CARD, { config });
      compile(BUTTON, { config });
      expect(config).toHaveBeenCalledOnce();
    });

    it('does not share the output file with inject mode', () => {
      const config = { tokens: { '#one': 'red' } };
      compile(CARD, { mode: 'inject', config });
      expect(compile(CARD, { config })).toContain('--one-color: red');
    });
  });

  describe('selector mode', () => {
    let tempDir: string;
    let outputPath: string;

    beforeEach(() => {
      tempDir = createTempDir();
      outputPath = path.join(tempDir, 'output.css');
    });

    afterEach(() => {
      clearWriterCache();
      resetConfig();
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    const keyframesIn = (css: string) =>
      [...css.matchAll(/@keyframes (\S+)/g)].map((m) => m[1]);

    it('keeps the rules of every call with the same selector', () => {
      const compile = (filename: string, styles: string[]) =>
        transformCode(
          `import { tastyStatic } from '@tastyle/compiler/static';\n` +
            styles
              .map((value) => `tastyStatic('body', { ${value} });`)
              .join('\n'),
          { output: outputPath },
          filename,
        );
      const rules = () =>
        fs.readFileSync(outputPath, 'utf-8').match(/^body .*$/gm);

      compile('a.ts', ['padding: 0', 'margin: 0']);
      compile('b.ts', ['color: "red"']);

      expect(rules()).toEqual([
        'body { padding: 0px; }',
        'body { margin: 0px; }',
        expect.stringContaining('color: red;'),
      ]);

      // A dev server compiles a file again after an edit.
      compile('a.ts', ['padding: 0', 'margin: "1x"']);

      expect(rules()).toEqual([
        'body { padding: 0px; }',
        'body { margin: 8px; }',
        expect.stringContaining('color: red;'),
      ]);
    });

    it('emits the animated keyframes once and keeps @starting-style', () => {
      transformCode(
        `
import { tastyStatic } from '@tastyle/compiler/static';

tastyStatic('.spinner', {
  animation: 'spin 1s linear infinite',
  opacity: { _: 1, '@starting': 0 },
  '@keyframes': { spin: { to: { transform: 'rotate(360deg)' } } },
});
`,
        { output: outputPath },
      );

      const css = fs.readFileSync(outputPath, 'utf-8');
      const names = keyframesIn(css);

      expect(names).toEqual([expect.stringMatching(/^tskf[a-f0-9]{8}$/)]);
      expect(css).toContain(`animation: ${names[0]} 1s linear infinite;`);
      expect(css).toContain('.spinner { @starting-style { opacity: 0; } }');
    });

    it('emits keyframes animated by configured global styles', () => {
      // The CSS file is written once a file contributes styles of its own.
      transformCode(
        `
import { tastyStatic } from '@tastyle/compiler/static';

tastyStatic('body', { margin: 0 });
`,
        {
          output: outputPath,
          config: {
            keyframes: { fade: { from: { opacity: 0 } } },
            globalStyles: {
              '.toast': { animation: 'fade 1s' },
              '.spinner': {
                animation: 'spin 1s',
                '@keyframes': { spin: { to: { transform: 'rotate(1turn)' } } },
              },
            },
          },
        },
      );

      const css = fs.readFileSync(outputPath, 'utf-8');
      const names = keyframesIn(css);

      expect(names).toHaveLength(2);
      expect(css).toContain(`.toast { animation: ${names[0]} 1s; }`);
      expect(css).toContain(`.spinner { animation: ${names[1]} 1s; }`);
    });

    it('emits keyframes shared by several sources once', () => {
      transformCode(
        `
import { tastyStatic } from '@tastyle/compiler/static';

const toast = tastyStatic({ animation: 'fade 1s' });
`,
        {
          output: outputPath,
          config: {
            keyframes: { fade: { from: { opacity: 0 } } },
            globalStyles: {
              '.toast': { animation: 'fade 1s' },
              '.banner': { animation: 'fade 3s' },
            },
          },
        },
      );

      const css = fs.readFileSync(outputPath, 'utf-8');

      const names = keyframesIn(css);

      expect(names).toEqual([expect.stringMatching(/^tskf[a-f0-9]{8}$/)]);
      expect(css).toContain(`.toast { animation: ${names[0]} 1s; }`);
      expect(css).toContain(`.banner { animation: ${names[0]} 3s; }`);
    });

    it('re-applies its config when other configuration replaced it', () => {
      const options = {
        output: outputPath,
        config: { units: { u: '4px' } },
      };
      transformCode(
        `
import { tastyStatic } from '@tastyle/compiler/static';
tastyStatic('.a', { padding: '2u' });
`,
        options,
      );

      configureZeroElsewhere();

      transformCode(
        `
import { tastyStatic } from '@tastyle/compiler/static';
tastyStatic('.b', { padding: '2u' });
`,
        options,
      );

      const css = fs.readFileSync(outputPath, 'utf-8');
      expect(css).toContain('.a { padding: 8px; }');
      expect(css).toContain('.b { padding: 8px; }');
    });

    it('drops units and states removed by a config change', () => {
      const configPath = path.join(tempDir, 'tasty-zero.config.ts');
      const code = `
import { tastyStatic } from '@tastyle/compiler/static';

tastyStatic('.card', { padding: { _: '2u', '@narrow': '1u' } });
`;

      fs.writeFileSync(
        configPath,
        `export default { units: { u: '4px' }, states: { '@narrow': '@media(w < 600px)' } };`,
      );
      transformCode(code, { output: outputPath, configFile: configPath });
      const before = fs.readFileSync(outputPath, 'utf-8');
      expect(before).toContain('padding: 8px;');
      expect(before).toContain('@media (width < 600px)');

      fs.writeFileSync(configPath, `export default {};`);
      const later = new Date(Date.now() + 1000);
      fs.utimesSync(configPath, later, later);
      transformCode(code, { output: outputPath, configFile: configPath });
      const after = fs.readFileSync(outputPath, 'utf-8');

      // The `u` unit is gone, so `2u` no longer compiles to 8px. (`--gap`'s
      // default `@property` is 8px too, so check the declaration itself.)
      expect(after).not.toContain('padding: 8px;');
      expect(after).not.toContain('@media (width < 600px)');
    });
  });

  describe('the fonts, counter styles and functions of the configuration', () => {
    let tempDir: string;

    beforeEach(() => {
      tempDir = createTempDir();
    });

    afterEach(() => {
      clearWriterCache();
      resetConfig();
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    const mark = (symbols: string) => ({ system: 'cyclic', symbols });

    // The CSS minifier of Next.js keeps only the last counter style of a name,
    // also when that one is in a layer.
    it.each(['file', 'inject'] as const)(
      'come once, before a rule of the same name, in %s mode',
      (mode) => {
        const output = path.join(tempDir, 'output.css');
        const config: TastyZeroConfig = {
          fontFaces: { Brand: { src: 'url(/brand.woff2)' } },
          counterStyles: { mark: mark("'C'"), other: mark("'O'") },
          functions: { $$double: { args: ['$v'], result: '($v * 2)' } },
          globalStyles: {
            '.page': { '@counter-style': { other: mark("'P'") } },
          },
        };
        const compile = (call: string) =>
          transformCode(
            `import { tastyStatic } from '@tastyle/compiler/static';\n${call}`,
            { output, mode, config },
          )!;
        const code = [
          compile(
            `tastyStatic({
              '@font-face': { Own: { src: 'url(/own.woff2)' } },
              '@counter-style': { mark: ${JSON.stringify(mark("'OWN'"))} },
            });`,
          ),
          compile(`tastyStatic({ padding: '1px' });`),
        ];
        const injected = code.flatMap((text) =>
          Array.from(text.matchAll(/_\$i\("(.*)"\)/g), ([, css]) => css),
        );
        const css =
          mode === 'file'
            ? fs.readFileSync(output, 'utf8')
            : [...new Set(injected)].join('\n');

        expect(
          css
            .match(
              /(?:@layer tastyle \{ )?@(?:font-face|counter-style|function)[^}]*/g,
            )
            ?.map((rule) => rule.replace(/\s+/g, ' ').trim()),
        ).toEqual([
          "@layer tastyle { @counter-style other { system: cyclic; symbols: 'P';",
          expect.stringMatching(/^@font-face \{.*Brand/),
          "@layer tastyle { @counter-style mark { system: cyclic; symbols: 'C';",
          expect.stringMatching(/^@layer tastyle \{ @function --double/),
          expect.stringMatching(/^@font-face \{.*Own/),
          "@counter-style mark { system: cyclic; symbols: 'OWN';",
        ]);
      },
    );
  });

  describe('registered properties', () => {
    let tempDir: string;
    let outputPath: string;

    beforeEach(() => {
      tempDir = createTempDir();
      outputPath = path.join(tempDir, 'output.css');
    });

    afterEach(() => {
      clearWriterCache();
      resetConfig();
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    const propertyRule = (css: string, name: string) =>
      [...css.matchAll(/@property (\S+) \{[^}]*\}/g)]
        .filter((m) => m[1] === name)
        .map((m) => m[0]);

    const code = `
import { tastyStatic } from '@tastyle/compiler/static';

const card = tastyStatic({ fill: '#white', gap: '$gap', '$gap': '10px' });
`;

    it("emits Tasty's default properties, as the runtime registers them", () => {
      transformCode(code, { output: outputPath });
      const css = fs.readFileSync(outputPath, 'utf-8');

      expect(propertyRule(css, '--white-color')).toEqual([
        '@property --white-color { syntax: "<color>"; inherits: true; initial-value: rgb(255 255 255); }',
      ]);
      expect(propertyRule(css, '--border-color')).toHaveLength(1);
      expect(propertyRule(css, '--radius')).toHaveLength(1);
      // Inference sees `--gap: 10px` but leaves the registered property alone.
      expect(propertyRule(css, '--gap')).toEqual([
        `@property --gap { syntax: "<length>"; inherits: true; initial-value: ${DEFAULT_PROPERTIES.$gap.initialValue}; }`,
      ]);
      // Registered ahead of every rule that reads them.
      expect(css.indexOf('@property --white-color')).toBeLessThan(
        css.indexOf('--white-color)'),
      );
    });

    it('emits config.properties, overriding a default of the same name', () => {
      transformCode(code, {
        output: outputPath,
        config: {
          properties: {
            '$card-size': { syntax: '<length>', initialValue: '10px' },
            $gap: { syntax: '<length>', inherits: false, initialValue: '8px' },
          },
        },
      });
      const css = fs.readFileSync(outputPath, 'utf-8');

      expect(propertyRule(css, '--card-size')).toEqual([
        '@property --card-size { syntax: "<length>"; inherits: true; initial-value: 10px; }',
      ]);
      expect(propertyRule(css, '--gap')).toEqual([
        '@property --gap { syntax: "<length>"; inherits: false; initial-value: 8px; }',
      ]);
    });

    it('emits the properties that a style defines', () => {
      const definition = `'@property': { $angle: { syntax: '<angle>', initialValue: '10deg' } }`;
      transformCode(
        `
import { tastyStatic } from '@tastyle/compiler/static';

const card = tastyStatic({ rotate: '$angle', ${definition} });
tastyStatic('.legacy-card', { $angle: '20deg', rotate: '$angle', ${definition} });
`,
        { output: outputPath },
      );
      const css = fs.readFileSync(outputPath, 'utf-8');

      expect(propertyRule(css, '--angle')).toEqual([
        '@property --angle { syntax: "<angle>"; inherits: true; initial-value: 10deg; }',
      ]);
    });

    it('writes a definition that wins over the types of other calls', () => {
      const calls = [
        `tastyStatic({ width: '$bar', '@property': { $bar: { syntax: '<length>', inherits: false, initialValue: '40px' } } })`,
        `tastyStatic({ $bar: '200px', padding: '1px' })`,
        `tastyStatic({ $bar: '30deg' })`,
      ];

      for (const order of [calls, [...calls].reverse()]) {
        clearWriterCache();
        for (const call of order) {
          transformCode(
            `import { tastyStatic } from '@tastyle/compiler/static';
export const style = ${call};`,
            { output: outputPath },
          );
        }

        const css = fs.readFileSync(outputPath, 'utf-8');
        expect(propertyRule(css, '--bar')).toHaveLength(3);
        // The types are in a layer.
        expect(css.match(/^@property --bar .*/gm)).toEqual([
          '@property --bar { syntax: "<length>"; inherits: false; initial-value: 40px; }',
        ]);
      }
    });

    it('writes a definition that wins over the type of a configured token', () => {
      transformCode(
        `
import { tastyStatic } from '@tastyle/compiler/static';

export const card = tastyStatic({ rotate: '$lean', '@property': { $lean: { syntax: '<angle>', inherits: false, initialValue: '5deg' } } });
`,
        { output: outputPath, config: { tokens: { $lean: '10deg' } } },
      );
      const css = fs.readFileSync(outputPath, 'utf-8');

      expect(css).toMatch(
        /^@layer tastyle\.types \{ @property --lean .*0deg; \} \}$/m,
      );
      expect(css).toMatch(/^@property --lean .*initial-value: 5deg; \}$/m);
    });

    it('writes a type and the rule that removes it, for two modules', () => {
      for (const value of ['10px', '1em']) {
        transformCode(
          `
import { tastyStatic } from '@tastyle/compiler/static';

export const card = tastyStatic({ $pad: '${value}' });
`,
          { output: outputPath },
        );
      }
      const css = fs.readFileSync(outputPath, 'utf-8');

      expect(css).toMatch(/^@layer tastyle\.types \{ @property --pad /m);
      expect(css).toMatch(/^@layer tastyle \{ @property --pad .*"\*"/m);
    });

    describe('of a reference to a token that depends on the element', () => {
      const config: TastyZeroConfig = {
        tokens: { '#text': 'light-dark(black, white)', '#link': '#text' },
      };
      const untyped = (css: string) =>
        [...css.matchAll(/@property (--[\w-]+) \{ syntax: "\*"; inherits/g)]
          .map(([, name]) => name)
          .filter((name) => !name.includes('font'));

      function compile(files: string[][], options: TastyZeroBabelOptions) {
        clearWriterCache();
        return files.map((calls) => {
          const code = transformCode(
            `import { tastyStatic } from '@tastyle/compiler/static';\n${calls.join(';\n')}`,
            { output: outputPath, ...options },
          );
          return options.mode === 'inject'
            ? code!.replaceAll('\\"', '"')
            : fs.readFileSync(outputPath, 'utf-8');
        });
      }

      const [text, link, label] = [
        `tastyStatic({ '#text': 'light-dark(black, white)' })`,
        `tastyStatic('.link', { '#link': '#text' })`,
        `tastyStatic({ '#label': '#link', color: '#label' })`,
      ];

      it.each(['file', 'inject'] as const)(
        'of the configuration, in %s mode',
        (mode) => {
          const [css] = compile([[label]], { mode, config });

          expect(new Set(untyped(css))).toEqual(
            new Set(['--text-color', '--link-color', '--label-color']),
          );
          // Each rule is there once.
          expect(untyped(css)).toHaveLength(3);
        },
      );

      it.each(['file', 'inject'] as const)(
        'of the same file, in %s mode and any order',
        (mode) => {
          for (const calls of [
            [text, link, label],
            [label, text, link],
            [link, label, text],
            [label, link, text],
          ]) {
            const [css] = compile([calls], { mode });

            expect(new Set(untyped(css))).toEqual(
              new Set(['--text-color', '--link-color', '--label-color']),
            );
          }
        },
      );

      it('of another file, when all files have one CSS file', () => {
        for (const files of [
          [[text], [link], [label]],
          [[label], [link], [text]],
        ]) {
          expect(new Set(untyped(compile(files, {}).at(-1)!))).toEqual(
            new Set(['--text-color', '--link-color', '--label-color']),
          );
        }
      });

      it('never depends on the other files when each has its own CSS', () => {
        const [, , after] = compile([[text], [link], [label]], {
          mode: 'inject',
        });
        const [before] = compile([[label]], { mode: 'inject' });

        expect(after).toBe(before);
      });

      it.each([
        [{ '$text-color': { syntax: '*' } }, ['--link-color', '--label-color']],
        [{ '#text': {} }, []],
      ])('that is configured with %j', (properties, names) => {
        const [css] = compile([[label]], { config: { ...config, properties } });

        expect(untyped(css.replace(/^@property.*/gm, ''))).toEqual(names);
      });

      it('that a component defines, in any order', () => {
        const defined = `tastyStatic({ '@property': { '#text': {} }, '#text': 'Canvas' })`;

        for (const files of [
          [[defined], [label], [link]],
          [[link], [label], [defined]],
        ]) {
          expect(new Set(untyped(compile(files, {}).at(-1)!))).toEqual(
            new Set(['--link-color', '--label-color']),
          );
        }
      });

      it('writes nothing with autoPropertyTypes: false', () => {
        const [css] = compile([[text, link, label]], {
          config: { ...config, autoPropertyTypes: false },
        });

        expect(css).not.toMatch(/@property --(?:text|link|label)-color/);
      });
    });

    describe('from configured tokens, keyframes and global styles', () => {
      const config: TastyZeroConfig = {
        tokens: {
          $lean: '10deg',
          '#brand': 'purple',
          $copy: '$lean',
          $other: '$size',
          $track: '1em',
          '#surface': 'Canvas',
        },
        keyframes: {
          spin: { to: { $turn: '1turn' } },
          grow: { to: { $size: '30px' } },
        },
        globalStyles: {
          '.page': {
            '@property': { $lean: { syntax: '<angle>', inherits: false } },
            '@counter-style': { dash: { system: 'cyclic', symbols: '"-"' } },
            '@font-face': { Brand: { src: 'url(/brand.woff2)' } },
            '@function': { $$half: { args: ['$value'], result: '$value / 2' } },
            animation: 'spin 1s',
          },
        },
      };
      const animated = `
import { tastyStatic } from '@tastyle/compiler/static';

const card = tastyStatic({ animation: 'grow 1s', $size: '3rem', $lean: '1deg' });
`;
      const atRules = (css: string) =>
        css.match(
          /@(?:property|counter-style|font-face|function) [^{]*\{[^}]*\}/g,
        ) ?? [];

      /** What a server render writes for the same configuration and style. */
      function getServerRules(serverConfig: TastyZeroConfig) {
        resetConfig();
        configure(serverConfig);
        const collector = createServerStyleCollector();
        computeStylesWith(
          { animation: 'grow 1s', $size: '3rem', $lean: '1deg' },
          undefined,
          { getCollector: () => collector },
        );
        return atRules(collector.getCSS()).sort();
      }

      it.each(['file', 'inject'] as const)(
        'writes the rules of a server render in %s mode',
        (mode) => {
          const result = transformCode(animated, {
            output: outputPath,
            mode,
            config,
          });
          const css =
            mode === 'file'
              ? fs.readFileSync(outputPath, 'utf-8')
              : result!.replaceAll('\\"', '"');

          expect(atRules(css).sort()).toEqual(getServerRules(config));
          expect(propertyRule(css, '--size')).toEqual([
            '@property --size { syntax: "<length-percentage>"; inherits: true; initial-value: 0px; }',
          ]);
          // Only the property of the same styles gives its type.
          expect(propertyRule(css, '--copy')).toHaveLength(1);
          expect(propertyRule(css, '--other')).toHaveLength(0);
        },
      );

      it('writes only the defined ones with autoPropertyTypes: false', () => {
        const strict = { ...config, autoPropertyTypes: false };
        transformCode(animated, { output: outputPath, config: strict });
        const css = fs.readFileSync(outputPath, 'utf-8');

        expect(atRules(css).sort()).toEqual(getServerRules(strict));
        expect(propertyRule(css, '--lean')).toHaveLength(1);
        expect(css).not.toMatch(/@property --(?:turn|size|copy|brand-color) /);
      });
    });

    it('injects them once per file in inject mode', () => {
      const result = transformCode(code, {
        output: outputPath,
        mode: 'inject',
        config: {
          properties: { '$card-size': { syntax: '<length>' } },
        },
      });

      expect(result?.match(/_\$i\("@property /g)).toHaveLength(1);
      expect(result).toContain('@property --white-color');
      expect(result).toContain('@property --card-size');
    });
  });
});

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { build } from 'esbuild';
import type { BuildOptions } from 'esbuild';

import * as tasty from './index';

/**
 * One call of each style function, and a piece of the CSS it writes. The pieces
 * have no quotes, which the output of Server Components escapes.
 */
const styleFunctions = {
  useStyles: [`useStyles({ order: 3 })`, 'order: 3'],
  useGlobalStyles: [
    `useGlobalStyles('.page', { margin: '1x' })`,
    '.page { margin:',
  ],
  useRawCSS: [`useRawCSS('.raw { top: 0; }')`, '.raw { top: 0; }'],
  useKeyframes: [
    `useKeyframes({ from: { opacity: 0 } }, { name: 'fade' })`,
    '@keyframes fade',
  ],
  useProperty: [
    `useProperty('$turn', { syntax: '<angle>', initialValue: '0deg' })`,
    '@property --turn',
  ],
  useFontFace: [
    `useFontFace('Brand', { src: 'url(/brand.woff2)' })`,
    'url(/brand.woff2)',
  ],
  useCounterStyle: [
    `useCounterStyle({ system: 'cyclic', symbols: '"-"' }, { name: 'dash' })`,
    '@counter-style dash',
  ],
  useFunction: [
    `useFunction('$$double', { args: ['$value'], result: '(2 * $value)' })`,
    '@function --double',
  ],
} satisfies Partial<Record<keyof typeof tasty, [call: string, css: string]>>;

const names = Object.keys(styleFunctions);
const pieces = [
  ...Object.values(styleFunctions).map(([, css]) => css),
  // The `tasty()` element that puts the CSS of the functions on the page.
  'display: flex',
];

function bundle(contents: string, options: BuildOptions): Promise<string> {
  return build({
    stdin: { contents, resolveDir: import.meta.dirname },
    bundle: true,
    write: false,
    platform: 'node',
    logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"' },
    ...options,
  }).then(({ outputFiles }) => outputFiles![0].text);
}

function count(text: string, part: string): number {
  return text.split(part).length - 1;
}

it('covers every style function', () => {
  expect(names.sort()).toEqual(
    Object.keys(tasty)
      .filter((name) => name.startsWith('use'))
      .sort(),
  );
});

describe('the request cache in an app bundle', () => {
  it.each([...names, 'computeStyles', 'tasty'])(
    'comes with an import of %s alone',
    async (name) => {
      const code = await bundle(
        `import { ${name} } from '@tastyle/react'; console.log(${name});`,
        { format: 'esm', external: ['react'] },
      );

      expect(code).toMatch(/React\d*\.cache\(createRSCCache\)/);
    },
  );
});

describe('the request cache in Server Components', () => {
  let folder: string;
  let page: {
    render(requests: number): Promise<string[]>;
    computeOutsideRequest(): (string | undefined)[];
  };

  beforeAll(async () => {
    // React picks its server build through the `react-server` condition, which
    // Node takes only at its start. So the page is a bundle with its own React.
    const code = await bundle(
      `
        import { createElement } from 'react';
        import { renderToReadableStream } from 'react-server-dom-webpack/server.node';
        import { computeStyles, tasty, ${names.join(', ')} } from '@tastyle/react';

        const Box = tasty({ styles: { display: 'flex' } });

        async function Section({ meet }) {
          ${Object.values(styleFunctions)
            .map(([call]) => `${call};`)
            .join('\n')}
          await meet();
          return createElement(Box);
        }

        export function render(requests) {
          // Holds every request until all of them have called the functions.
          let waiting = requests * 2;
          let open;
          const all = new Promise((resolve) => (open = resolve));
          const meet = () => {
            if (--waiting === 0) open();
            return all;
          };

          return Promise.all(
            Array.from({ length: requests }, () =>
              new Response(
                renderToReadableStream(
                  createElement('main', null, [
                    createElement(Section, { key: 1, meet }),
                    createElement(Section, { key: 2, meet }),
                  ]),
                  null,
                ),
              ).text(),
            ),
          );
        }

        export function computeOutsideRequest() {
          return [1, 2].map(() => computeStyles({ display: 'grid' }).css);
        }
      `,
      { format: 'cjs', conditions: ['react-server'] },
    );

    folder = await mkdtemp(join(tmpdir(), 'tasty-server-components-'));
    const file = join(folder, 'page.cjs');
    await writeFile(file, code);
    page = createRequire(import.meta.url)(file);
  }, 30_000);

  afterAll(() => rm(folder, { recursive: true, force: true }));

  it('writes the CSS of every style function once in a request', async () => {
    const [output] = await page.render(1);

    for (const css of pieces) {
      expect([css, count(output, css)]).toEqual([css, 1]);
    }
  });

  it('keeps two requests at the same time apart', async () => {
    const outputs = await page.render(2);

    expect(outputs).toHaveLength(2);
    expect(outputs[1]).toBe(outputs[0]);
    for (const css of pieces) {
      expect([css, count(outputs[1], css)]).toEqual([css, 1]);
    }
  });

  it('remembers nothing outside a request', () => {
    const [first, second] = page.computeOutsideRequest();

    expect(first).toContain('display: grid');
    expect(second).toBe(first);
  });
});

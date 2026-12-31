import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { build } from 'esbuild';
import type { BuildOptions, Plugin } from 'esbuild';
import { createElement, isValidElement, use } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { createFromReadableStream } from 'react-server-dom-webpack/client.node';

import * as tasty from './index';
import * as styledElement from './styled-element';
import { classesIn, renderStream } from './test/render-stream';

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

/**
 * What a framework does with a file that starts with `'use client'`: Server
 * Components get references to its exports, and the browser gets the file.
 */
const clientFiles: Plugin = {
  name: 'client-files',
  setup(build) {
    build.onLoad({ filter: /[\\/]styled-element\.ts$/ }, () => ({
      contents: `
        import { registerClientReference } from 'react-server-dom-webpack/server.node';
        export const StyledElement = registerClientReference(
          () => {}, 'styled-element', 'StyledElement',
        );
      `,
      resolveDir: import.meta.dirname,
    }));
  },
};
/** What the server says about each of those files. */
const clientManifest = Object.fromEntries(
  ['styled-element', 'link', 'image', 'slow'].map((id) => [
    id,
    { id, chunks: id === 'slow' ? ['slow', 'slow.js'] : [], name: '' },
  ]),
);
/** A script that is still loading. */
vi.stubGlobal('__webpack_chunk_load__', () => new Promise(vi.fn()));
vi.stubGlobal(
  '__webpack_require__',
  (id: string) =>
    ({ link: { Link: 'a' }, image: { Image: 'img' } })[id] ?? styledElement,
);

/** What the browser gets from the output of Server Components. */
function parse<T>(output: string): Promise<T> {
  return createFromReadableStream<T>(new Response(output).body!, {
    serverConsumerManifest: {
      moduleLoading: null,
      moduleMap: null,
      serverModuleMap: null,
    },
  });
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

      expect(code).toMatch(/\bcache\d*\(createRSCCache\)/);
    },
  );
});

describe('the request cache in Server Components', () => {
  let folder: string;
  let page: {
    render(requests: number): Promise<string[]>;
    renderFallback(): Promise<string>;
    renderDeep(depth: number): Promise<string>;
    renderKinds(): Promise<string>;
    renderSlow(): Promise<string>;
    computeOutsideRequest(): (string | undefined)[];
  };

  beforeAll(async () => {
    // React picks its server build through the `react-server` condition, which
    // Node takes only at its start. So the page is a bundle with its own React.
    const code = await bundle(
      `
        import { createElement, Suspense } from 'react';
        import {
          createClientModuleProxy,
          registerClientReference,
          renderToReadableStream,
        } from 'react-server-dom-webpack/server.node';
        import { computeStyles, tasty, ${names.join(', ')} } from '@tastyle/react';

        const Box = tasty({ styles: { display: 'flex' } });

        const toText = (element) =>
          new Response(
            renderToReadableStream(element, ${JSON.stringify(clientManifest)}),
          ).text();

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
              toText(
                createElement('main', null, [
                  createElement(Section, { key: 1, meet }),
                  createElement(Section, { key: 2, meet }),
                ]),
              ),
            ),
          );
        }

        const Tile = tasty({
          styles: {
            width: '20x',
            animation: 'pulse 1s',
            '@keyframes': { pulse: { from: { opacity: 0 } } },
          },
        });

        function Loader({ children }) {
          useKeyframes({ from: { opacity: 0.5 } });
          useCounterStyle({ system: 'cyclic', symbols: '"-"' });
          useFontFace('Loader', { src: 'url(/loader.woff2)' });
          return createElement(Tile, null, children);
        }

        export function renderFallback() {
          return toText(
            createElement(
              Suspense,
              { fallback: createElement(Loader, null, 'wait') },
              createElement('section', null, createElement(Loader, null, 'content')),
            ),
          );
        }

        export function renderDeep(depth) {
          let page = null;
          for (let i = 0; i < depth; i++) {
            page = createElement('section', null, createElement(Box, null, page));
          }
          return toText(page);
        }

        const styles = { display: 'flex' };
        // The reference of a CommonJS file, such as next/image. It throws when
        // someone reads a property that it doesn't know.
        const { Image } = createClientModuleProxy('image');
        const kinds = {
          first: Box,
          again: Box,
          void: tasty({ as: 'input', styles }),
          unstyled: tasty({}),
          client: tasty({
            as: registerClientReference(() => {}, 'link', 'Link'),
            styles,
          }),
          commonjs: tasty({ as: Image, styles }),
          part: tasty({ elements: { Part: 'b' } }).Part,
        };

        export function renderKinds() {
          return toText(
            createElement(
              'main',
              null,
              Object.entries(kinds).map(([title, Kind]) =>
                createElement(Kind, { key: title, title }),
              ),
            ),
          );
        }

        const Slow = tasty({
          as: registerClientReference(() => {}, 'slow', 'Slow'),
          styles,
        });

        export function renderSlow() {
          return toText(createElement('main', null, createElement(Slow)));
        }

        export function computeOutsideRequest() {
          return [1, 2].map(() => computeStyles({ display: 'grid' }).css);
        }
      `,
      { format: 'cjs', conditions: ['react-server'], plugins: [clientFiles] },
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

  it('gives content its styles when React never renders the fallback', async () => {
    const output = await page.renderFallback();
    const content = parse<ReactNode>(output);
    const html = await renderStream(createElement(() => use(content)));

    // The fallback comes first in the payload, so it was the first to need them.
    expect(output.indexOf('wait')).toBeLessThan(output.indexOf('content'));
    expect(html).not.toContain('wait');

    for (const className of classesIn(html)[0].split(' ')) {
      expect(html).toContain(`.${className}.${className} {`);
    }
    expect(html).toContain('width: 160px');
    expect(count(html, '@keyframes pulse')).toBe(1);
    // And the rules of style functions that are named after their content.
    expect(count(html, '@keyframes tkf')).toBe(1);
    expect(count(html, '@counter-style tcs')).toBe(1);
    expect(count(html, 'url(/loader.woff2)')).toBe(1);
  });

  it('sends one element for each component, so a client component can clone it', async () => {
    const main = await parse<
      ReactElement<{ children: ReactElement<{ title: string }>[] }>
    >(await page.renderKinds());

    expect(main.props.children.map(({ props }) => props.title)).toEqual([
      'first',
      'again',
      'void',
      'unstyled',
      'client',
      'commonjs',
      'part',
    ]);
  });

  it('does not hold up an element until the script of a client component loads', async () => {
    const main = await parse<ReactElement<{ children: ReactNode }>>(
      await page.renderSlow(),
    );
    // React makes a lazy child of an element that has to wait.
    expect(isValidElement(main.props.children)).toBe(true);
  });

  it('sends no word for a prop that nobody set', async () => {
    expect(await page.renderKinds()).not.toContain('$undefined');
  });

  it('refers to CSS that is in the payload already in a few characters', async () => {
    const output = await page.renderDeep(20);

    expect(count(output, 'display: flex')).toBe(1);
    // A row and an index, and not the path through the page.
    expect(output.match(/"\$[0-9a-f]+:0"/g)).toHaveLength(19);
  });

  it('remembers nothing outside a request', () => {
    const [first, second] = page.computeOutsideRequest();

    expect(first).toContain('display: grid');
    expect(second).toBe(first);
  });
});

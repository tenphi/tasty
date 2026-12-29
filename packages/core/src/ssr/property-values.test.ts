/**
 * An inferred type must not change a value that depends on the element that uses
 * it. Each page here is read with the types and without them, for both orders of
 * its styles, written by the browser and by the server.
 */
import { computeStyles } from '../compute-styles';
import { configure, resetConfig } from '../config';
import type { TastyConfig } from '../config';
import { destroy } from '../injector';
import type { Styles } from '../styles/types';

import { ServerStyleCollector } from './collector';
import { registerSSRCollectorGetterGlobal } from './ssr-collector-ref';

/** Their fonts, colors and boxes differ from those of the root element. */
const CONTEXTS = [
  'font-size: 50px; line-height: 3; color-scheme: dark; width: 300px; container-type: inline-size;',
  'font-size: 20px; line-height: 2; color-scheme: light; width: 200px; container-type: inline-size; writing-mode: vertical-rl;',
];

const READ = [
  'font-size',
  'letter-spacing',
  'line-height',
  'padding-top',
  'width',
  'color',
  'background-color',
] as const;

interface Page {
  config?: Partial<TastyConfig>;
  elements: Styles[];
}

function serverRender(collector: ServerStyleCollector, render: () => void) {
  registerSSRCollectorGetterGlobal(() => collector);
  try {
    render();
  } finally {
    registerSSRCollectorGetterGlobal(null as never);
  }
}

/** Puts what a collector has now on the page. */
function receive(collector: ServerStyleCollector): void {
  const tag = document.createElement('style');
  tag.setAttribute('data-tastyle-ssr', '');
  tag.textContent = collector.flushCSS();
  document.head.append(tag);
  (window.__TASTY__ ??= []).push(...collector.getRenderedClassNames());
}

function reset(): void {
  destroy();
  resetConfig();
  delete window.__TASTY__;
  document.body.textContent = '';
  for (const tag of document.querySelectorAll('[data-tastyle-ssr]')) {
    tag.remove();
  }
}

beforeEach(reset);
afterEach(reset);

/** Gives the renders of a page a side: which ones the server does, and when. */
type Write = (renders: (() => void)[]) => void;

const inBrowser: Write = (renders) => renders.forEach((render) => render());

const PATHS: Record<string, Write> = {
  'in the browser': inBrowser,
  'on the server, and after hydration': (renders) => {
    const collector = new ServerStyleCollector();
    serverRender(collector, () => inBrowser(renders));
    receive(collector);
    inBrowser(renders);
  },
  'with streaming': (renders) => {
    const collector = new ServerStyleCollector();
    for (const render of renders) {
      serverRender(collector, render);
      receive(collector);
    }
  },
  'on the server, and the last one in the browser': (renders) => {
    const collector = new ServerStyleCollector();
    collector.collectInternals();
    serverRender(collector, () => inBrowser(renders.slice(0, -1)));
    receive(collector);
    inBrowser(renders);
  },
};

/** The values of the root element, then of each element in each context. */
function readPage(
  { config, elements }: Page,
  write: Write,
  autoPropertyTypes = true,
  isReversed = false,
): Record<string, string>[] {
  reset();
  configure({ ...config, autoPropertyTypes });

  const classNames: string[] = [];
  const renders = elements.map((styles, index) => () => {
    classNames[index] = computeStyles(styles).className;
  });
  write(isReversed ? renders.reverse() : renders);

  const nodes: Element[] = [document.documentElement];
  for (const className of classNames) {
    for (const style of CONTEXTS) {
      const context = document.createElement('div');
      context.setAttribute('style', style);
      const node = document.createElement('div');
      node.className = className;
      context.append(node);
      document.body.append(context);
      nodes.push(node);
    }
  }

  return nodes.map((node) => {
    const style = getComputedStyle(node);
    return Object.fromEntries(
      READ.map((name) => [name, style.getPropertyValue(name)]),
    );
  });
}

const use: Styles = {
  padding: '($pad, 7px)',
  letterSpacing: '($track, 3px)',
  width: '($width, 70px)',
};

const presets: Page = {
  config: {
    presets: {
      display: {
        fontSize: '56px',
        lineHeight: '1.2em',
        letterSpacing: '-0.045em',
      },
      half: { fontSize: '0.5em', lineHeight: 'normal' },
    },
  },
  elements: [{ preset: 'display' }, { preset: 'half' }],
};

const colors: Page = {
  config: {
    tokens: {
      '#text': 'light-dark(rgb(9 9 9), rgb(8 8 8))',
      '#surface': 'Canvas',
      '#link': '#text',
    },
  },
  elements: [
    { color: '#text', fill: '#surface' },
    { color: '#link', fill: '#text.5' },
  ],
};

const rootPreset: Page = {
  config: {
    presets: { body: { fontSize: '1.25rem', lineHeight: '1.5rem' } },
    globalStyles: { html: { preset: 'body' } },
  },
  elements: [{ preset: 'body' }],
};

const pages: Record<string, Page> = {
  'presets in em': presets,
  'colors of a color scheme': colors,
  'a preset in rem on the root element': rootPreset,
  'tokens in em and in units of a container': {
    config: { tokens: { $pad: '1em', $track: '(1em + 2px)', $width: '10cqw' } },
    elements: [use, { ...use, order: 1 }],
  },
  'references to a token in em': {
    config: { tokens: { $a: '1em', $pad: '$a', $width: '($pad * 2)' } },
    elements: [use, { ...use, order: 1 }],
  },
  'one name in em and in px': {
    elements: [
      { ...use, $pad: '1em' },
      { ...use, $pad: '10px' },
      { ...use, $pad: { _: '10px', ':empty': '2em' } },
      use,
    ],
  },
  'a configured name in px, and in em later': {
    config: { tokens: { $pad: '10px' } },
    elements: [use, { ...use, $pad: '1em' }],
  },
  'a configured name in em, and in px later': {
    config: { tokens: { $pad: '1em' } },
    elements: [use, { ...use, $pad: '10px' }],
  },
};

describe.each(Object.entries(pages))('%s', (_, page) => {
  describe.each([false, true])('with the styles reversed: %s', (isReversed) => {
    it.each(Object.entries(PATHS))('looks as without types %s', (_, write) => {
      const expected = readPage(page, inBrowser, false);

      expect(readPage(page, write, true, isReversed)).toEqual(expected);
    });
  });
});

describe.each(Object.entries(PATHS))(
  'the values of an element %s',
  (_, write) => {
    it('are its own, for em', () => {
      const [, preset, , half] = readPage(presets, write);

      expect(preset).toMatchObject({
        'font-size': '56px',
        'line-height': '67.2px',
        'letter-spacing': '-2.52px',
      });
      expect(half).toMatchObject({
        'font-size': '25px',
        'line-height': 'normal',
      });
    });

    it('are its own, for colors', () => {
      const [, dark, light] = readPage(colors, write);

      expect(dark.color).toBe('rgb(8, 8, 8)');
      expect(light.color).toBe('rgb(9, 9, 9)');
      expect(dark['background-color']).not.toBe(light['background-color']);
    });

    it('follow the root element, for rem', () => {
      const [root, element] = readPage(rootPreset, write);

      expect(root['font-size']).toBe('20px');
      expect(element['font-size']).toBe('25px');
    });

    it('are computed where a definition with a type is set', () => {
      const properties = { $pad: { syntax: '<length>', initialValue: '0px' } };
      const config = { tokens: { $pad: '1em' }, properties };

      const [, element] = readPage({ config, elements: [use] }, write);
      expect(element['padding-top']).toBe('16px');
    });
  },
);

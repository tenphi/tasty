/**
 * `useGlobalStyles()`, `useRawCSS()` with an `id` and `useKeyframes()` with a
 * `name` have one place on the page, and new styles replace the old ones there,
 * also those that the server wrote. These tests read what an element gets.
 */
import { configure, resetConfig } from '../config';
import { destroy, getCSSText, getRawCSSText } from '../injector';
import type { KeyframesSteps } from '../injector/types';
import { emitGlobalStyles } from '../style-functions/global-styles';
import { emitKeyframes } from '../style-functions/keyframes';
import { emitRawCSS } from '../style-functions/raw-css';
import type { Styles } from '../styles/types';

import { ServerStyleCollector } from './collector';
import { registerSSRCollectorGetterGlobal } from './ssr-collector-ref';

type Render = () => unknown;

const box = document.createElement('div');

function serverRender(collector: ServerStyleCollector, ...renders: Render[]) {
  registerSSRCollectorGetterGlobal(() => collector);
  try {
    for (const render of renders) render();
  } finally {
    registerSSRCollectorGetterGlobal(null as never);
  }
}

/** Puts a part of a server response on the page. */
function receive(collector: ServerStyleCollector, parent = document.head) {
  const tag = document.createElement('style');
  tag.setAttribute('data-tastyle-ssr', '');
  tag.textContent = collector.flushCSS();
  parent.append(tag);
  (window.__TASTY__ ??= []).push(...collector.getRenderedClassNames());
}

/** A page from the server, whose browser renders the same. */
function hydrate(...renders: Render[]): void {
  const collector = new ServerStyleCollector();
  serverRender(collector, ...renders);
  receive(collector);
  for (const render of renders) render();
}

function show(html: string): void {
  box.innerHTML = html;
  document.body.append(box);
}

const valueOf = (property: string) =>
  getComputedStyle(box.firstElementChild!).getPropertyValue(property);

const globalStyles = (styles: Styles, id?: string) => () =>
  emitGlobalStyles('.x', styles, { id });
const rawCSS = (css: string, id?: string) => () => emitRawCSS(css, { id });
const keyframes = (steps: KeyframesSteps) => () =>
  emitKeyframes(steps, { name: 'grow' });

function reset(): void {
  destroy();
  resetConfig();
  delete window.__TASTY__;
  box.remove();
  for (const tag of document.querySelectorAll('[data-tastyle-ssr]')) {
    tag.remove();
  }
}

beforeEach(reset);
afterEach(reset);

const places: { title: string; html: string; renders: [Render, Render] }[] = [
  {
    title: 'useGlobalStyles()',
    html: '<p class="x">',
    renders: [
      globalStyles({ opacity: { _: 0.5, '@media(w >= 1px)': 0.2 }, zIndex: 1 }),
      globalStyles({ zIndex: { _: 2, '@media(w >= 1px)': 3 } }),
    ],
  },
  {
    title: 'useGlobalStyles() with an id',
    html: '<p class="x">',
    renders: [
      globalStyles({ opacity: 0.5, zIndex: 1 }, 'a'),
      globalStyles({ zIndex: 3 }, 'a'),
    ],
  },
  {
    title: 'useRawCSS()',
    html: '<p class="x">',
    renders: [
      rawCSS('/* 1 */ .x{opacity:.5} @media all{.x{z-index:1}} .y{}', 'a'),
      rawCSS('.x { z-index: 3 }', 'a'),
    ],
  },
  {
    title: 'useKeyframes()',
    html: '<p style="animation: grow 1s linear infinite">',
    renders: [
      keyframes({ from: { opacity: 0.5, zIndex: 1 }, to: { zIndex: 1 } }),
      keyframes({ from: { zIndex: 3 }, to: { zIndex: 3 } }),
    ],
  },
];

describe.each(places)('$title', ({ html, renders: [first, next] }) => {
  it.each(['head', 'body'] as const)(
    'replaces the styles of the server in the %s',
    (parent) => {
      const collector = new ServerStyleCollector();
      serverRender(collector, first);
      receive(collector, document[parent]);
      show(html);

      for (let i = 0; i < 2; i++) {
        first();
        expect(valueOf('z-index')).toBe('1');
        expect(valueOf('opacity')).not.toBe('1');
        next();
        expect(valueOf('z-index')).toBe('3');
        expect(valueOf('opacity')).toBe('1');
      }
    },
  );

  it('replaces them in a batch', () => {
    configure({ batchInjection: 'always' });
    hydrate(first);
    show(html);
    next();
    first();
    next();
    getCSSText();

    expect(valueOf('z-index')).toBe('3');
    expect(valueOf('opacity')).toBe('1');
  });

  it('replaces them in an extracted stylesheet', async () => {
    const collector = new ServerStyleCollector();
    serverRender(collector, first);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.setAttribute('data-tastyle-ssr', '');
    link.href = URL.createObjectURL(
      new Blob([collector.flushCSS()], { type: 'text/css' }),
    );
    await new Promise((resolve) => {
      link.onload = resolve;
      document.head.append(link);
    });
    receive(collector);
    show(html);
    first();
    next();

    expect(valueOf('z-index')).toBe('3');
    expect(valueOf('opacity')).toBe('1');
    URL.revokeObjectURL(link.href);
  });

  it('writes them after a stylesheet that the browser can not read', () => {
    hydrate(first);
    show(html);
    const { sheet } =
      document.querySelector<HTMLStyleElement>('[data-tastyle-ssr]')!;
    Object.defineProperty(sheet, 'cssRules', {
      get() {
        throw new DOMException('Cannot access rules', 'SecurityError');
      },
    });
    next();

    expect(valueOf('z-index')).toBe('3');
  });

  it('writes them again for an injector that comes later', () => {
    hydrate(first);
    show(html);
    next();
    destroy();
    first();

    expect(valueOf('z-index')).toBe('1');
  });

  it('replaces them after destroy() too', () => {
    const collector = new ServerStyleCollector();
    serverRender(collector, first);
    receive(collector, document.body);
    first();
    show(html);
    for (const render of [next, next, first, next]) {
      destroy();
      render();
      const isFirst = render === first;
      expect(valueOf('z-index')).toBe(isFirst ? '1' : '3');
      expect(valueOf('opacity') === '1').toBe(!isFirst);
    }
  });

  // `<ClientRouter />` of Astro puts the new page there, then calls destroy().
  it('keeps them on the next page of the server', () => {
    hydrate(first);
    show(html);
    next();

    for (const tag of document.querySelectorAll('[data-tastyle-ssr]')) {
      tag.remove();
    }
    const collector = new ServerStyleCollector();
    serverRender(collector, next);
    receive(collector);
    destroy();
    next();

    expect(valueOf('z-index')).toBe('3');
  });

  it('writes nothing while it has what the server wrote', () => {
    hydrate(first);

    expect(getCSSText() + getRawCSSText()).toBe('');
  });
});

describe('the same CSS in two places', () => {
  const styles = { opacity: 0.5 };
  const css = '.x { opacity: 0.5; }';

  it('stays in the configured styles', () => {
    configure({ globalStyles: { '.x': styles } });
    hydrate(globalStyles(styles));
    show('<p class="x">');
    globalStyles({})();

    expect(valueOf('opacity')).toBe('0.5');
  });

  it('stays in the configured styles of the next page', () => {
    configure({ globalStyles: { '.x': styles } });
    hydrate(globalStyles(styles, 'a'));
    show('<p class="x">');

    for (const tag of document.querySelectorAll('[data-tastyle-ssr]')) {
      tag.remove();
    }
    window.__TASTY__ = [];
    destroy();
    const collector = new ServerStyleCollector();
    serverRender(collector, globalStyles({ order: 1 }, 'b'));
    receive(collector);
    globalStyles({ zIndex: 1 }, 'a')();

    expect(valueOf('opacity')).toBe('0.5');
  });

  it.each([
    [
      globalStyles(styles, 'a'),
      globalStyles(styles, 'b'),
      globalStyles({}, 'a'),
      globalStyles({}, 'b'),
    ],
    [rawCSS(css, 'a'), rawCSS(css, 'b'), rawCSS('', 'a'), rawCSS('', 'b')],
    [globalStyles(styles), rawCSS(css, 'b'), globalStyles({}), rawCSS('', 'b')],
  ])('stays until both are empty (%#)', (a, b, clearA, clearB) => {
    hydrate(a, b);
    show('<p class="x">');
    clearA();
    expect(valueOf('opacity')).toBe('0.5');
    clearB();
    expect(valueOf('opacity')).toBe('1');
  });

  it.each([
    [globalStyles(styles), globalStyles({})],
    [rawCSS(css, 'a'), rawCSS('', 'a')],
  ])('is emptied after destroy() too (%#)', (full, empty) => {
    hydrate(full);
    show('<p class="x">');
    destroy();
    empty();
    expect(valueOf('opacity')).toBe('1');
  });

  it('is written for a place that the server didn’t know', () => {
    hydrate(globalStyles(styles, 'a'));
    show('<p class="x">');
    globalStyles(styles, 'b')();
    globalStyles({}, 'b')();
    expect(valueOf('opacity')).toBe('0.5');

    globalStyles(styles, 'b')();
    globalStyles({}, 'a')();
    expect(valueOf('opacity')).toBe('0.5');
  });
});

describe.each([
  [
    'useGlobalStyles()',
    (z: number, id: string) => globalStyles({ zIndex: z }, id),
  ],
  [
    'useRawCSS()',
    (z: number, id: string) => rawCSS(`.x { z-index: ${z} }`, id),
  ],
])('two calls of %s with one id', (_title, place) => {
  it('keep the place of the first one', () => {
    const calls = [place(1, 'a'), place(2, 'b'), place(3, 'a')];
    const collector = new ServerStyleCollector();
    serverRender(collector, ...calls);
    receive(collector);
    show('<p class="x">');
    expect(valueOf('z-index')).toBe('2');

    reset();
    show('<p class="x">');
    for (const call of calls) call();
    expect(valueOf('z-index')).toBe('2');
  });

  it.each([true, false])('keep the order of two (hydrated: %s)', (hydrated) => {
    const [a, b] = [place(1, 'a'), place(2, 'b')];
    if (hydrated) hydrate(a, b);
    else for (const call of [a, b]) call();
    show('<p class="x">');

    for (const [change, z] of [
      [place(3, 'a'), '2'],
      [place(4, 'b'), '4'],
      [place(5, 'a'), '4'],
    ] as const) {
      change();
      expect(valueOf('z-index')).toBe(z);
    }
    destroy();
    if (!hydrated) expect(valueOf('z-index')).toBe('auto');
    // What replaced the server's went away with the rest.
    a();
    b();
    expect(valueOf('z-index')).toBe('2');
  });

  it('stream the last one, and the browser can replace it', () => {
    const collector = new ServerStyleCollector();
    serverRender(collector, place(1, 'a'));
    receive(collector);
    serverRender(collector, place(3, 'a'));
    receive(collector, document.body);
    show('<p class="x">');
    place(1, 'a')();
    expect(valueOf('z-index')).toBe('3');

    for (const z of [3, 4, 1]) {
      place(z, 'a')();
      expect(valueOf('z-index')).toBe(String(z));
    }
  });
});

it('raw CSS comes before the other rules, as on a server', () => {
  const red = rawCSS('.x { color: red }');
  const blue = globalStyles({ color: 'blue' });
  show('<p class="x">');
  blue();
  red();
  expect(valueOf('color')).toBe('rgb(0, 0, 255)');

  reset();
  show('<p class="x">');
  hydrate(blue, red);
  expect(valueOf('color')).toBe('rgb(0, 0, 255)');

  reset();
  show('<p class="x">');
  hydrate(blue);
  red();
  expect(valueOf('color')).toBe('rgb(0, 0, 255)');
});

/**
 * `useGlobalStyles()`, `useRawCSS()` with an `id` and `useKeyframes()` with a
 * `name` have one place on the page, and new styles replace the old ones there,
 * also those that the server wrote. Raw CSS comes after all other rules. These
 * tests read what an element gets.
 */
import { computeStyles } from '../compute-styles';
import { configure, resetConfig } from '../config';
import { destroy, getCSSText, injectRawCSS } from '../injector';
import type { KeyframesSteps } from '../injector/types';
import { emitGlobalStyles } from '../style-functions/global-styles';
import { emitKeyframes } from '../style-functions/keyframes';
import { emitRawCSS } from '../style-functions/raw-css';
import type { Styles } from '../styles/types';

import { ServerStyleCollector } from './collector';
import { hydrateTastyClasses } from './hydrate';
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

/** How many rules of the page have this text. */
const countOf = (text: string) =>
  Array.from(document.styleSheets)
    .flatMap(({ cssRules }) => Array.from(cssRules, (rule) => rule.cssText))
    .join('\n')
    .split(text).length - 1;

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

  it.each([
    [1, [first, next, first]],
    [3, [first, next, first, next]],
    [1, [first, next, next, first]],
  ])('ends a batch with the last ones (z-index %i)', (z, renders) => {
    configure({ batchInjection: 'always' });
    hydrate(first);
    show(html);
    for (const render of renders) render();
    getCSSText();

    expect(valueOf('z-index')).toBe(`${z}`);
    expect(valueOf('opacity') === '1').toBe(z === 3);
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

  it('leaves the CSS of the server while it has the same', () => {
    const collector = new ServerStyleCollector();
    serverRender(collector, first);
    receive(collector);
    const { sheet } =
      document.querySelector<HTMLStyleElement>('[data-tastyle-ssr]')!;
    const rules = () => Array.from(sheet!.cssRules, (rule) => rule.cssText);
    const before = rules();
    first();

    expect(rules()).toEqual(before);
    // Only raw CSS has a copy, which comes after the components of later.
    expect(getCSSText()).toBe('');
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

  const raw = (z: number) => rawCSS(`.x { z-index: ${z}; }`, 'raw');
  const other = (z: number) => rawCSS(`.x{z-index:${z}}`, 'other');
  const global = (z: number) => globalStyles({ zIndex: z });
  const byId = (z: number) => globalStyles({ zIndex: z }, 'id');

  // Raw CSS comes last, whatever the order of the calls.
  it.each([
    { calls: [global, byId], first: global, last: byId },
    { calls: [raw, other], first: raw, last: other },
    { calls: [raw, global], first: global, last: raw },
    { calls: [global, raw], first: global, last: raw },
  ])('keeps its order in both (%#)', ({ calls, first, last }) => {
    hydrate(...calls.map((call) => call(1)));
    show('<p class="x">');
    first(2)();
    expect(valueOf('z-index')).toBe('1');
    last(3)();
    expect(valueOf('z-index')).toBe('3');
    first(4)();
    expect(valueOf('z-index')).toBe('3');
  });

  it('is found in the last sheet that has it', () => {
    const collector = new ServerStyleCollector();
    serverRender(collector, globalStyles({ zIndex: 1 }));
    receive(collector);
    serverRender(collector, globalStyles({ zIndex: 1 }, 'late'));
    receive(collector, document.body);
    show('<p class="x">');
    globalStyles({ zIndex: 1 })();
    globalStyles({ zIndex: 1 }, 'late')();

    globalStyles({ zIndex: 2 })();
    expect(valueOf('z-index')).toBe('1');
    globalStyles({ zIndex: 3 }, 'late')();
    expect(valueOf('z-index')).toBe('3');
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

  it('leave nothing of the styles before', () => {
    hydrate(place(1, 'a'), place(2, 'a'));
    show('<p class="x">');
    place(3, 'a')();
    expect(valueOf('z-index')).toBe('3');
    expect([1, 2, 3].map((z) => countOf(`z-index: ${z}`))).toEqual([0, 0, 1]);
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

// The browser writes the longhands of such a shorthand without their values.
it.each([
  {
    title: 'useGlobalStyles()',
    property: 'border-top-width',
    render: (order: number) =>
      globalStyles({ border: true, borderBottom: 0, order }),
  },
  {
    title: 'useRawCSS()',
    property: 'padding-left',
    render: (order: number) =>
      rawCSS(
        `.x { --p: 1px; padding: var(--p); padding-top: 0; order: ${order} }`,
        'a',
      ),
  },
])(
  'a shorthand with var() before a longhand stays: $title',
  ({ property, render }) => {
    hydrate(render(1));
    show('<p class="x">');
    render(2)();
    expect(valueOf(property)).toBe('1px');
    expect(valueOf('order')).toBe('2');
    destroy();
    expect(valueOf(property)).toBe('1px');
    expect(valueOf('order')).toBe('1');
  },
);

it('two copies of Tasty know what the other one wrote', async () => {
  const path = '../style-functions/global-styles.ts?copy';
  const copy: { emitGlobalStyles: typeof emitGlobalStyles } = await import(
    /* @vite-ignore */ path
  );
  expect(copy.emitGlobalStyles).not.toBe(emitGlobalStyles);

  const styles = { zIndex: 1 };
  show('<p class="x">');
  emitGlobalStyles('.x', styles);
  copy.emitGlobalStyles('.x', { opacity: 0.5 });
  expect(valueOf('z-index')).toBe('auto');
  emitGlobalStyles('.x', styles);
  expect(valueOf('z-index')).toBe('1');
});

it.each([true, false])(
  'hydrateTastyClasses() can run again, for a second root (with a list: %s)',
  (hasList) => {
    const render = (z: number) => globalStyles({ zIndex: z }, 'a');
    hydrate(render(1));
    show('<p class="x">');
    const list = hasList ? [...window.__TASTY__!] : undefined;
    hydrateTastyClasses(list);

    render(2)();
    hydrateTastyClasses(list);
    render(1)();
    expect(valueOf('z-index')).toBe('1');
    expect(window.__TASTY__).toHaveLength(1);
  },
);

it.each([true, false])(
  'styles keep their place while they are empty (hydrated: %s)',
  (isHydrated) => {
    const global = (z: number | null, id: string) =>
      globalStyles(z === null ? {} : { zIndex: z }, id)();
    const raw = (z: number | null, id: string) =>
      rawCSS(z === null ? '' : `.x { order: ${z} }`, id)();
    // Raw CSS has one from its first call. Global styles get it with the first
    // styles, because the server writes nothing before.
    const first = [
      () => global(1, 'a'),
      () => global(2, 'b'),
      () => raw(null, 'a'),
      () => raw(2, 'b'),
      () => global(null, 'c'),
    ];
    if (isHydrated) hydrate(...first);
    else for (const render of first) render();
    show('<p class="x">');

    for (const z of [null, 3, 1]) {
      global(z, 'a');
      raw(z, 'a');
      expect(valueOf('z-index')).toBe('2');
      expect(valueOf('order')).toBe('2');
    }
    global(null, 'b');
    raw(null, 'b');
    expect(valueOf('z-index')).toBe('1');
    expect(valueOf('order')).toBe('1');
    global(3, 'c');
    global(4, 'b');
    expect(valueOf('z-index')).toBe('3');
  },
);

it('styles with an `id` move to another selector', () => {
  const element = document.createElement('p');
  element.className = 'b';
  document.body.append(element);

  emitGlobalStyles('.a', { zIndex: 1 }, { id: 'layer' });
  emitGlobalStyles('.b', { zIndex: 1 }, { id: 'layer' });

  expect(getComputedStyle(element).zIndex).toBe('1');
  element.className = 'a';
  expect(getComputedStyle(element).zIndex).toBe('auto');
  element.remove();
});

it('styles keep their place when the browser drops them', () => {
  const global = (selector: string, z: number, id: string) =>
    emitGlobalStyles(selector, { zIndex: z }, { id });
  show('<p class="x">');
  global('.x', 1, 'a');
  global('.x', 2, 'b');
  global('.x::-moz-x', 3, 'a');
  global('.x', 4, 'a');

  expect(valueOf('z-index')).toBe('2');
});

describe('raw CSS that only the browser writes', () => {
  const late = (z: number) => rawCSS(`.x { z-index: ${z} }`, 'late');

  it('comes after all of the server', () => {
    const collector = new ServerStyleCollector();
    serverRender(
      collector,
      // The browser doesn't render this one.
      rawCSS('.x { z-index: 1; opacity: 0.5; order: 1 }'),
      globalStyles({ order: 2 }),
    );
    receive(collector);
    globalStyles({ order: 2 })();
    show('<p class="x">');

    rawCSS('.x { z-index: 2; opacity: 0.2; order: 3 }')();
    late(3)();
    const values = () => ['z-index', 'opacity', 'order'].map(valueOf);
    expect(values()).toEqual(['3', '0.2', '3']);
    late(4)();
    expect(values()).toEqual(['4', '0.2', '3']);
    destroy();
    expect(values()).toEqual(['1', '0.5', '1']);
    late(5)();
    expect(values()).toEqual(['5', '0.5', '1']);
  });

  it('comes after the server without its list', () => {
    const collector = new ServerStyleCollector();
    serverRender(collector, rawCSS('.x { z-index: 1 }'));
    receive(collector);
    delete window.__TASTY__;
    show('<p class="x">');
    late(2)();
    expect(valueOf('z-index')).toBe('2');
  });

  it('comes before what a stream sends in a later part', () => {
    const collector = new ServerStyleCollector();
    serverRender(collector, globalStyles({ order: 1, zIndex: 1 }));
    receive(collector);
    rawCSS('.x { z-index: 2; order: 2 }')();
    serverRender(collector, rawCSS('.x { order: 3 }'));
    receive(collector, document.body);
    show('<p class="x">');
    late(4)();

    expect(valueOf('z-index')).toBe('4');
    expect(valueOf('order')).toBe('3');
  });

  it('can have a brace too much', () => {
    hydrate(late(1));
    show('<p class="x">');
    rawCSS('.x { z-index: 2 } }', 'late')();
    expect(valueOf('z-index')).toBe('2');
  });
});

describe('an @import in raw CSS', () => {
  const importOf = (css: string) =>
    `/* 1 */ @import url("data:text/css;charset=utf-8,${css}")`;
  const expectZ = (z: string) =>
    vi.waitFor(() => expect(valueOf('z-index')).toBe(z));

  it.each([true, false])('loads (hydrated: %s)', async (isHydrated) => {
    const renders = [
      rawCSS('.x { order: 1 }'),
      rawCSS(`${importOf('.x{z-index:1}')}; .x { opacity: 0.5 }`, 'a'),
      rawCSS(importOf('.y{}')),
      rawCSS('.x { order: 2 }'),
    ];
    if (isHydrated) hydrate(...renders);
    else for (const render of renders) render();
    show('<p class="x">');
    await expectZ('1');
    expect(valueOf('order')).toBe('2');
    expect(valueOf('opacity')).toBe('0.5');

    rawCSS(`${importOf('.x{z-index:1}')}; .x { opacity: 0.6 }`, 'a')();
    await expectZ('1');
    expect(valueOf('opacity')).toBe('0.6');

    // Its URL starts with the one before.
    rawCSS(`${importOf('.x{z-index:1}.x{z-index:2}')};`, 'a')();
    await expectZ('2');
    expect(valueOf('opacity')).toBe('1');

    rawCSS('.x { order: 3 }', 'a')();
    await expectZ('auto');
    expect(valueOf('order')).toBe('2');

    destroy();
    for (const render of renders) render();
    await expectZ('1');
    expect(valueOf('opacity')).toBe('0.5');
  });
});

describe('raw CSS wins over a rule of the same weight', () => {
  const PROPERTIES = ['--side', 'z-index', 'order', 'opacity'];
  const raw = rawCSS(
    ':root{--side:1} .x{z-index:1;order:1} .x.x{opacity:0.1}',
    'a',
  );
  const byTasty = { opacity: 0.2 };
  const component = () => computeStyles(byTasty);
  const global = globalStyles({ order: 2 });

  beforeEach(() => {
    configure({
      tokens: { $side: 2 },
      globalStyles: { '.x': { zIndex: 2 } },
    });
  });

  /** Of a token, a configured global style, a global style and a component */
  const values = () => {
    getCSSText();
    show('<p class="x">');
    box.firstElementChild!.className += ` ${computeStyles(byTasty).className}`;
    return PROPERTIES.map((name) => valueOf(name));
  };
  const WON = ['1', '1', '1', '0.1'];

  it.each<[string, Render[]]>([
    ['after it', [global, component, raw]],
    ['before it', [raw, global, component]],
  ])('%s, without a server', (_, renders) => {
    for (const render of renders) render();
    expect(values()).toEqual(WON);
  });

  describe.each(['head', 'body'] as const)(
    'of a server, in the %s',
    (parent) => {
      it.each<[string, Render[], Render[]]>([
        ['before hydration', [raw, global, component], []],
        ['after hydration', [raw, global, component], [raw, global, component]],
        ['when it mounts later', [global, component], [global, component, raw]],
        ['when the others mount later', [raw], [raw, global, component]],
        ['when all mount later', [], [raw, global, component]],
      ])('%s', (_, onServer, inBrowser) => {
        const collector = new ServerStyleCollector();
        collector.collectInternals();
        serverRender(collector, ...onServer);
        receive(collector, document[parent]);
        for (const render of inBrowser) render();
        expect(values()).toEqual(WON);
        raw();
        expect(values()).toEqual(WON);
      });
    },
  );

  it.each([true, false])(
    'of injectRawCSS() in a module before configure() (hydrated: %s)',
    (isHydrated) => {
      const { dispose } = injectRawCSS('.x.x { opacity: 0.1; order: 1 }');
      configure({ tokens: { $side: 3 } });
      if (isHydrated) hydrate(global);
      global();
      expect(values()).toEqual(['3', '2', '1', '0.1']);
      dispose();
      expect(values()).toEqual(['3', '2', '2', '0.2']);
    },
  );
});

import {
  createElement,
  Fragment,
  lazy,
  Suspense,
  use,
  useContext,
  useMemo,
  type ElementType,
  type ReactNode,
} from 'react';
import { renderToStaticMarkup, renderToString, resume } from 'react-dom/server';
import { prerender } from 'react-dom/static';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { configure, resetConfig } from '@tastyle/core/src/config';
import { hashAtRule, hashString } from '@tastyle/core/src/utils/hash';
import {
  useCounterStyle,
  useFontFace,
  useFunction,
  useGlobalStyles,
  useKeyframes,
  useProperty,
  useRawCSS,
} from '../hooks';
import { createStyledElement } from '../inline-styles';
import { computeStyles } from '../request-scope';
import { tasty } from '../tasty';
import { classesIn, renderStream, sleep } from '../test/render-stream';

import type { ServerStyleCollector } from '@tastyle/core/src/ssr/collector';
import { getTastySSRContext } from './context';
// The entry, not its modules: importing it registers the collector lookup.
import {
  createServerStyleCollector,
  runWithCollector,
} from '@tastyle/core/ssr';

const insertedHTML: (() => ReactNode)[] = [];

vi.mock('next/navigation', async () => ({
  ServerInsertedHTMLContext: (await import('react')).createContext(null),
  useServerInsertedHTML(callback: () => ReactNode) {
    insertedHTML.push(callback);
  },
}));

import { ServerInsertedHTMLContext } from 'next/navigation';

import { TastyRegistry } from './next';

beforeEach(() => {
  resetConfig();
  insertedHTML.length = 0;
});

afterEach(() => {
  resetConfig();
});

function flushInsertedHTML(): string {
  return insertedHTML
    .map((callback) => renderToStaticMarkup(callback()))
    .join('');
}

/** What the scripts in a part of the page add to `window.__TASTY__`. */
const namesIn = (html: string): string[] =>
  [...html.matchAll(/\.push\(([^)]*)\)/g)].flatMap(
    ([, list]) => JSON.parse(`[${list}]`) as string[],
  );

function RouteArtifacts() {
  useProperty('$route-angle', {
    syntax: '<angle>',
    inherits: false,
    initialValue: '0deg',
  });
  useFontFace('Route Face', { src: 'local("Courier")' });
  useCounterStyle(
    { system: 'cyclic', symbols: '"route"' },
    { name: 'route-counter' },
  );
  useFunction('$$route-double', {
    args: ['$value'],
    result: '($value * 2)',
  });
  useRawCSS('.route-raw { --route-raw: 1; }');
  useGlobalStyles('.route-global', { color: 'blue' });
  useKeyframes(
    { from: { opacity: 0 }, to: { opacity: 1 } },
    { name: 'route-fade' },
  );
  return null;
}

describe('TastyRegistry shared stylesheet', () => {
  it('links shared globals once and streams only route-specific CSS', () => {
    configure({
      nonce: 'nonce-value',
      tokens: { '$shared-gap': '12px' },
      globalStyles: { body: { margin: '0' } },
    });
    const Box = tasty({ styles: { display: 'block', padding: '2px' } });

    const html = renderToString(
      createElement(
        TastyRegistry,
        { sharedStylesheet: '/_tasty/tasty.shared.abc.css' },
        createElement(
          Fragment,
          null,
          createElement(RouteArtifacts),
          createElement(Box),
        ),
      ),
    );

    const first = flushInsertedHTML();
    expect(first).toContain('rel="stylesheet"');
    expect(first).toContain('href="/_tasty/tasty.shared.abc.css"');
    expect(first).toContain('data-tastyle-ssr=""');
    expect(first).toContain('nonce="nonce-value"');
    expect(first).toContain('display: block');
    expect(first).not.toContain('--shared-gap: 12px');
    expect(first).not.toContain('body');
    expect(first).toContain('@property --route-angle');
    expect(first).toContain('font-family: "Route Face"');
    expect(first).toContain('@counter-style route-counter');
    expect(first).toContain('@function --route-double');
    expect(first).toContain('.route-raw');
    expect(first).toContain('.route-global');
    expect(first).toContain('@keyframes route-fade');
    // The at-rules above, except @property, which the browser finds by itself.
    const atRules = first.match(
      /@(?:font-face|counter-style|function) [^{]*\{[^}]*\}|@keyframes .*\}/g,
    )!;
    expect(atRules).toHaveLength(4);
    // A place of a style function, with its CSS.
    const places = (
      [
        ['raw:', /\.route-raw .*\}/],
        ['global:.route-global:', /\.route-global .*\}/],
      ] as const
    ).map(([place, pattern]) => {
      const [css] = pattern.exec(first)!;
      return `${place}${hashString(css)}${css}`;
    });
    expect(namesIn(first)).toEqual([
      ...classesIn(html).join(' ').split(' '),
      ...[...atRules, ...places].map(hashAtRule),
    ]);

    expect(flushInsertedHTML()).toBe('');
  });

  it('lists the at-rules of the shared stylesheet, also without new CSS', () => {
    configure({
      fontFaces: { Brand: { src: 'local("Courier")' } },
      counterStyles: { mark: { system: 'cyclic', symbols: '"-"' } },
    });
    const flush = (transferCache?: boolean) => {
      insertedHTML.length = 0;
      renderToString(
        createElement(TastyRegistry, {
          sharedStylesheet: '/shared.css',
          transferCache,
          children: null,
        }),
      );
      return flushInsertedHTML();
    };

    expect(flush()).not.toContain('<style');
    expect(namesIn(flush())).toEqual([
      hashAtRule('@font-face { font-family: "Brand"; src: local("Courier"); }'),
      hashAtRule('@counter-style mark { system: cyclic; symbols: "-"; }'),
    ]);
    expect(flush(false)).toMatch(/^<link [^>]*>$/);
  });

  it('lists what each part of a stream adds', () => {
    const fade = (to: number) => ({ to: { opacity: to } });
    const Early = tasty({
      styles: { animation: 'fade 1s', '@keyframes': { fade: fade(0) } },
    });
    const Late = tasty({
      styles: { animation: 'fade 1s', '@keyframes': { fade: fade(1) } },
    });
    let collector!: ServerStyleCollector;
    function Probe() {
      collector = useContext(getTastySSRContext())!;
      return null;
    }

    renderToString(createElement(TastyRegistry, null, createElement(Probe)));
    const parts = [Early, Late].map((Box) => {
      runWithCollector(collector, () => renderToString(createElement(Box)));
      return flushInsertedHTML();
    });

    for (const part of parts) {
      const atRules = part.match(/@keyframes .*\}/g)!;
      expect(atRules).toHaveLength(1);
      expect(namesIn(part)).toEqual([
        expect.stringMatching(/^t\w+$/),
        hashAtRule(atRules[0]),
      ]);
    }
  });

  it('keeps configured globals inline when shared output is disabled', () => {
    configure({
      tokens: { '$inline-gap': '7px' },
      globalStyles: { body: { margin: '0' } },
    });
    const Box = tasty({ styles: { display: 'block' } });

    renderToString(
      createElement(
        TastyRegistry,
        { sharedStylesheet: false },
        createElement(Box),
      ),
    );

    const output = flushInsertedHTML();
    expect(output).not.toContain('rel="stylesheet"');
    expect(output).toContain('--inline-gap: 7px');
    expect(output).toContain('body');
    expect(output).toContain('display: block');
  });

  it('writes the configured globals for a page of Server Components', () => {
    configure({
      tokens: { '$server-gap': '7px' },
      globalStyles: { body: { margin: '0' } },
    });

    // The registry gets their HTML, and none of their styles.
    renderToString(
      createElement(
        TastyRegistry,
        { sharedStylesheet: false },
        createElement('div', { className: 't1abc' }),
      ),
    );

    const output = flushInsertedHTML();
    expect(output).toContain('--server-gap: 7px');
    expect(output).toContain('body');
    expect(flushInsertedHTML()).toBe('');
  });
});

describe('TastyRegistry with cacheComponents', () => {
  interface PageOptions {
    sharedStylesheet?: string;
    /** What the late part has around it */
    Between?: ElementType<{ children: ReactNode }>;
  }

  const Early = tasty({ styles: { display: 'block' } });
  const Late = tasty({ styles: { display: 'grid' } });

  function Dynamic({ data }: { data: Promise<string> }) {
    use(data);
    useGlobalStyles('body', { margin: '1px' });
    return createElement(Late);
  }

  /** The page of a new response: Next.js gives each one a function. */
  function page(
    data: Promise<string>,
    { sharedStylesheet, Between = Fragment }: PageOptions = {},
  ) {
    insertedHTML.length = 0;
    return createElement(
      ServerInsertedHTMLContext!,
      { value: () => undefined },
      createElement(
        'html',
        null,
        createElement(
          'body',
          null,
          createElement(
            TastyRegistry,
            { sharedStylesheet },
            createElement(Early),
            createElement(
              Suspense,
              { fallback: 'loading' },
              createElement(Between, null, createElement(Dynamic, { data })),
            ),
          ),
        ),
      ),
    );
  }

  /** The part that the build renders, and the one that a request adds. */
  async function render(options?: PageOptions) {
    const build = new AbortController();
    const shell = prerender(page(new Promise(() => undefined), options), {
      signal: build.signal,
      onError: () => undefined,
    });
    await sleep(0);
    build.abort();
    const { postponed } = await shell;
    const head = flushInsertedHTML();

    const { allReady } = await resume(
      page(Promise.resolve('data'), options),
      JSON.parse(JSON.stringify(postponed)),
    );
    await allReady;
    return { head, body: flushInsertedHTML() };
  }

  it('writes the configured CSS only into the static shell', async () => {
    configure({
      nonce: 'nonce-value',
      tokens: { '$shell-gap': '7px' },
      globalStyles: { body: { margin: '0' } },
      functions: { $$double: { args: ['$value'], result: '($value * 2)' } },
    });

    const { head, body } = await render();

    expect(head.match(/--shell-gap: 7px/g)).toHaveLength(1);
    expect(head).toContain('display: block');
    // The rule for `body` would lose if the configured one came again.
    expect(body).toMatch(
      /^<style data-tastyle-ssr="" nonce="nonce-value">body \{ margin: 1px; \}\n\.\w+\.\w+ \{ display: grid; \}<\/style><script/,
    );
  });

  it('links the shared stylesheet only in the static shell', async () => {
    const { head, body } = await render({ sharedStylesheet: '/shared.css' });

    expect(head.match(/<link /g)).toHaveLength(1);
    expect(body).toContain('display: grid');
    expect(body).not.toContain('<link ');
  });

  it('writes nothing twice when Next.js renders a response twice', () => {
    configure({ tokens: { '$shell-gap': '7px' } });
    const response = page(Promise.resolve('data'));

    renderToString(response);
    renderToString(response);

    const html = flushInsertedHTML();
    expect(html.match(/--shell-gap: 7px/g)).toHaveLength(1);
    expect(html.match(/display: block/g)).toHaveLength(1);
  });

  it('writes the configured CSS once with a registry in the late part', async () => {
    configure({ globalStyles: { body: { margin: '0' } } });

    const { head, body } = await render({ Between: TastyRegistry });

    expect(head).toContain('body { margin: 0; }');
    expect(body).toContain('body { margin: 1px; }');
    expect(body).not.toContain('body { margin: 0; }');
  });
});

describe('TastyRegistry collector lookup', () => {
  function Late({
    ready,
    children,
  }: {
    ready: Promise<void>;
    children: ReactNode;
  }) {
    use(ready);
    return children;
  }

  /**
   * Renders `content` behind Suspense in a registry and returns the HTML and
   * the registry's collector. `wait` is what suspends it, or for how long. Run
   * two at once with the first one waiting longer, so the two requests' renders
   * interleave.
   */
  async function request(content: ReactNode, wait: number | Promise<void>) {
    let collector: ServerStyleCollector | null = null;

    function Probe() {
      collector = useContext(getTastySSRContext());
      return null;
    }

    const ready = typeof wait === 'number' ? sleep(wait) : wait;
    const html = await renderStream(
      createElement(
        TastyRegistry,
        null,
        createElement(Probe),
        createElement(
          Suspense,
          { fallback: null },
          createElement(Late, { ready }, content),
        ),
      ),
    );

    return { html, collector: collector as ServerStyleCollector | null };
  }

  it("keeps concurrent requests' tasty() styles in their own registries", async () => {
    const Padded = tasty({ styles: { padding: '2x' } });
    const Spaced = tasty({ styles: { margin: '3x' } });

    const [slow, fast] = await Promise.all([
      request(createElement(Padded), 30),
      request(createElement(Spaced), 5),
    ]);

    const [slowClass] = classesIn(slow.html);
    const [fastClass] = classesIn(fast.html);
    expect(slowClass).toMatch(/^t[a-z0-9]+$/);
    expect(fastClass).toMatch(/^t[a-z0-9]+$/);

    expect(slow.collector?.getRenderedClassNames()).toEqual([slowClass]);
    expect(slow.collector?.getCSS()).toContain('padding: 16px');
    expect(slow.collector?.getCSS()).not.toContain('margin: 24px');

    expect(fast.collector?.getRenderedClassNames()).toEqual([fastClass]);
    expect(fast.collector?.getCSS()).toContain('margin: 24px');
    expect(fast.collector?.getCSS()).not.toContain('padding: 16px');
  });

  it("keeps concurrent requests' style functions in their own registries", async () => {
    function Global({ selector }: { selector: string }) {
      useGlobalStyles(selector, { color: 'red' });
      return null;
    }

    const [slow, fast] = await Promise.all([
      request(createElement(Global, { selector: '.slow-request' }), 30),
      request(createElement(Global, { selector: '.fast-request' }), 5),
    ]);

    expect(slow.collector?.getCSS()).toContain('.slow-request');
    expect(slow.collector?.getCSS()).not.toContain('.fast-request');
    expect(fast.collector?.getCSS()).toContain('.fast-request');
    expect(fast.collector?.getCSS()).not.toContain('.slow-request');
  });

  /**
   * What React waits for when a client component is below an async Server
   * Component. It continues the render straight from `arrive()`, so in the
   * async context of whoever reads the payload, and not in that of the request.
   */
  function payload() {
    const waiting: (() => void)[] = [];
    return {
      then: (resolve: () => void) => void waiting.push(resolve),
      arrive: () => waiting.splice(0).forEach((resolve) => resolve()),
    };
  }

  it('finds the registry of the request below an async Server Component', async () => {
    const Box = tasty({ styles: { display: 'grid' } });
    const ids = [1, 2, 3];
    const payloads = ids.map(payload);

    function Client({ id }: { id: number }) {
      useGlobalStyles(`.global-${id}`, { color: 'red' });
      useRawCSS(`.raw-${id} { top: 0; }`, { id: 'slot' });
      computeStyles({ order: id });
      return createElement(Box, { styles: { width: `${id}px` } });
    }

    const requests = ids.map((id, index) =>
      request(
        createElement(Client, { id }),
        payloads[index] as unknown as Promise<void>,
      ),
    );
    // Every request is waiting before the first one goes on.
    await sleep(10);
    payloads.forEach(({ arrive }) => arrive());

    for (const [index, { collector }] of (
      await Promise.all(requests)
    ).entries()) {
      const id = ids[index];
      const css = collector?.getCSS() ?? '';
      expect(css).toContain(`.global-${id} {`);
      expect(css).toContain(`.raw-${id} {`);
      expect(css).toContain(`order: ${id};`);
      expect(css).toContain(`width: ${id}px`);
      expect(css.match(/\.(?:global|raw)-\d/g)).toHaveLength(2);
    }
  });

  it('collects into the nearest registry', () => {
    const collectors: Record<string, ServerStyleCollector | null> = {};

    function Style({ name }: { name: string }) {
      collectors[name] = useContext(getTastySSRContext());
      useRawCSS(`.${name} { top: 0; }`);
      return null;
    }
    const style = (name: string) => createElement(Style, { name });

    renderToString(
      createElement(
        Fragment,
        null,
        createElement(
          TastyRegistry,
          null,
          style('outer'),
          createElement(TastyRegistry, null, style('inner')),
          style('after-inner'),
        ),
        createElement(TastyRegistry, null, style('second')),
      ),
    );

    // Each one starts with the configured CSS.
    const css = (name: string) =>
      collectors[name]
        ?.getCSS()
        .split('\n')
        .filter((rule) => rule[0] === '.')
        .sort();
    expect(css('outer')).toEqual([
      '.after-inner { top: 0; }',
      '.outer { top: 0; }',
    ]);
    expect(css('inner')).toEqual(['.inner { top: 0; }']);
    expect(css('second')).toEqual(['.second { top: 0; }']);
  });

  it('gives an animation the same name in every registry of a page', () => {
    function Animated({ steps }: { steps: Record<string, object> }) {
      return createElement('i', {
        style: { animationName: useKeyframes(steps) },
      });
    }
    const fade = { from: { opacity: 0 } };
    const grow = { from: { scale: 0 } };
    const registry = (...all: Record<string, object>[]) =>
      createElement(
        TastyRegistry,
        null,
        all.map((steps, key) => createElement(Animated, { key, steps })),
      );

    const html = renderToString(
      createElement(Fragment, null, registry(fade, grow), registry(grow, fade)),
    );

    const names = [...html.matchAll(/animation-name:([\w-]+)/g)].map(
      (m) => m[1],
    );
    const [fadeName, growName] = names;
    expect(growName).not.toBe(fadeName);
    expect(names).toEqual([fadeName, growName, growName, fadeName]);
  });

  it('collects from a condition, a loop and the callback of a hook without a word', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const error = vi.spyOn(console, 'error');
    let collector: ServerStyleCollector | null = null;

    function Page({ count }: { count: number }) {
      collector = useContext(getTastySSRContext());
      if (count > 1) useRawCSS('.condition { top: 0; }');
      for (let i = 0; i < count; i++) useRawCSS(`.loop-${i} { top: 0; }`);
      const className = useMemo(
        () => computeStyles({ order: count }).className,
        [count],
      );
      return createElement('main', { className });
    }

    try {
      renderToString(
        createElement(TastyRegistry, null, createElement(Page, { count: 2 })),
      );

      const css = (collector as ServerStyleCollector | null)?.getCSS();
      for (const part of ['.condition', '.loop-0', '.loop-1', 'order: 2']) {
        expect(css).toContain(part);
      }
      expect(error).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it('collects nothing outside a render', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const error = vi.spyOn(console, 'error');
    const warn = vi.spyOn(console, 'warn').mockReturnValue(undefined);
    let collector: ServerStyleCollector | null = null;

    function Probe() {
      collector = useContext(getTastySSRContext());
      return null;
    }

    try {
      renderToString(createElement(TastyRegistry, null, createElement(Probe)));
      useRawCSS('.outside { top: 0; }');
      const { css } = computeStyles({ order: 7 });

      // The caller gets the CSS back, as in a script.
      expect(css).toContain('order: 7');
      expect((collector as ServerStyleCollector | null)?.flushCSS()).toBe('');
      expect(error).not.toHaveBeenCalled();
      expect(String(warn.mock.calls[0]?.[0])).toContain(
        'without a style collector',
      );
    } finally {
      error.mockRestore();
      warn.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it('leaves runWithCollector() to tasty() outside a registry', () => {
    const Box = tasty({ styles: { padding: '2x' } });

    // A registry rendered earlier in this module graph.
    renderToString(createElement(TastyRegistry, null, createElement(Box)));

    const collector = createServerStyleCollector();
    const html = runWithCollector(collector, () =>
      renderToString(createElement(Box)),
    );

    expect(collector.getRenderedClassNames()).toEqual(classesIn(html));
    expect(collector.getCSS()).toContain('padding: 16px');
  });
});

describe('TastyRegistry with a nonce', () => {
  /** An element of a Server Component, with a global rule of its page. */
  const element = (name: string) =>
    createStyledElement('div', { className: name }, [
      { href: name, css: `.${name}.${name} { color: red; }` },
      { css: `.of-${name} { margin: 0; }` },
    ]);
  const tag = (name: string) =>
    `<style data-tastyle-ssr="" data-href="${name}" nonce="abc">.${name}.${name} { color: red; }</style>` +
    `<script nonce="abc">(window.__TASTY__=window.__TASTY__||[]).push("${name}")</script>`;

  it('writes the styles of Server Components outside of their elements', async () => {
    configure({ nonce: 'abc', globalStyles: { body: { margin: '0' } } });
    const flushed: string[] = [];
    // Next.js asks for them before each part of the stream.
    const Late = lazy(async () => {
      await sleep(1);
      flushed.push(flushInsertedHTML());
      return { default: () => [element('t1'), element('t2')] };
    });

    const html = await renderStream(
      createElement(
        TastyRegistry,
        null,
        createElement(
          Suspense,
          { fallback: element('t1') },
          createElement(Late),
        ),
      ),
    );
    flushed.push(flushInsertedHTML(), flushInsertedHTML());

    // The CSS of the configuration comes first.
    expect(flushed[0]).toMatch(
      /^<style data-tastyle-ssr="" nonce="abc">[^]*\nbody { margin: 0; }<\/style>/,
    );
    expect(flushed[0].endsWith(tag('t1'))).toBe(true);
    expect(flushed.slice(1)).toEqual([tag('t2'), '']);
    expect(html).not.toContain('color: red');
    // The page can lose a global rule with its element.
    expect(html).toContain('<style data-tasty-rsc="" nonce="abc">.of-t2');
  });

  it('writes no text that ends the tag', async () => {
    configure({ nonce: 'abc' });
    const css = `.t3 { background: url("data:image/svg+xml,<svg><style></style></svg>"); }`;
    await renderStream(
      createElement(
        TastyRegistry,
        null,
        createStyledElement('div', {}, [{ href: 't3', css }]),
      ),
    );

    expect(flushInsertedHTML().match(/<\/style>/g)).toHaveLength(2);
  });
});

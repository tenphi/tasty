import {
  createElement,
  Fragment,
  Suspense,
  use,
  useContext,
  type ReactNode,
} from 'react';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { configure, resetConfig } from '@tastyle/core/src/config';
import {
  useCounterStyle,
  useFontFace,
  useFunction,
  useGlobalStyles,
  useKeyframes,
  useProperty,
  useRawCSS,
} from '../hooks';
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

vi.mock('next/navigation', () => ({
  useServerInsertedHTML(callback: () => ReactNode) {
    insertedHTML.push(callback);
  },
}));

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

    renderToString(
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
    expect(first).toContain('window.__TASTY__');

    expect(flushInsertedHTML()).not.toContain('rel="stylesheet"');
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
   * the registry's collector. Run two at once with the first one waiting
   * longer, so the two requests' renders interleave.
   */
  async function request(content: ReactNode, delay: number) {
    let collector: ServerStyleCollector | null = null;

    function Probe() {
      collector = useContext(getTastySSRContext());
      return null;
    }

    const ready = sleep(delay);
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

  it('falls back to the registry created last without AsyncLocalStorage', async () => {
    // A server with neither `globalThis.AsyncLocalStorage` (Next.js sets it)
    // nor `process.getBuiltinModule()` (Node 20.16+).
    const host = process as { getBuiltinModule?: unknown };
    const getBuiltinModule = host.getBuiltinModule;
    host.getBuiltinModule = undefined;
    vi.resetModules();

    try {
      const { TastyRegistry: Registry } = await import('./next');
      const hooks = await import('../hooks');
      const context = await import('./context');
      let collector: ServerStyleCollector | null = null;

      function Probe() {
        collector = useContext(context.getTastySSRContext());
        hooks.useGlobalStyles('.no-storage', { color: 'red' });
        return null;
      }

      renderToString(createElement(Registry, null, createElement(Probe)));

      expect((collector as ServerStyleCollector | null)?.getCSS()).toContain(
        '.no-storage',
      );
    } finally {
      host.getBuiltinModule = getBuiltinModule;
      vi.resetModules();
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

import { PassThrough } from 'node:stream';

import { createElement as h, Suspense, use, type ReactNode } from 'react';
import { renderToPipeableStream, renderToString } from 'react-dom/server';

import { computeStyles } from '../compute-styles';
import { resetConfig } from '../config';
import { useStyles } from '../hooks/useStyles';
import type { Styles } from '../styles/types';

import { getTastySSRContext } from './context';
// The entry, not its modules: importing it registers the collector lookup.
import { createServerStyleCollector, runWithCollector } from './index';

afterEach(() => {
  resetConfig();
});

function Styled({ styles, ready }: { styles: Styles; ready?: Promise<void> }) {
  if (ready) use(ready);
  const { className } = useStyles(styles);
  return h('output', { className }, 'total');
}

/** The class names an HTML string puts on elements. */
function classesIn(html: string): string[] {
  return [...html.matchAll(/class="([^"]+)"/g)].map((match) => match[1]);
}

/** Streams `element` to the end, the way a request handler would. */
function renderStream(element: ReactNode): Promise<string> {
  return new Promise((resolve, reject) => {
    const stream = renderToPipeableStream(element, {
      onAllReady() {
        const sink = new PassThrough();
        let html = '';
        sink.on('data', (chunk) => (html += chunk));
        sink.on('end', () => resolve(html));
        stream.pipe(sink);
      },
      onShellError: reject,
      onError: reject,
    });
  });
}

describe('useStyles() under runWithCollector()', () => {
  it('collects the class and its CSS, as computeStyles() does', () => {
    const collector = createServerStyleCollector();
    const html = runWithCollector(collector, () =>
      renderToString(h(Styled, { styles: { padding: '2x' } })),
    );

    const [className] = classesIn(html);
    expect(className).toBe(computeStyles({ padding: '2x' }).className);
    expect(collector.getRenderedClassNames()).toEqual([className]);
    expect(collector.getCSS()).toContain('padding: 16px');
  });

  it('keeps concurrent requests apart across Suspense', async () => {
    // Each request suspends before useStyles() runs, and the one that starts
    // first resumes last, so the two renders interleave.
    async function request(styles: Styles, delay: number) {
      const collector = createServerStyleCollector();
      const ready = new Promise<void>((resolve) => setTimeout(resolve, delay));
      const html = await runWithCollector(collector, () =>
        renderStream(
          h(Suspense, { fallback: null }, h(Styled, { styles, ready })),
        ),
      );
      return { html, collector };
    }

    const [slow, fast] = await Promise.all([
      request({ padding: '2x' }, 30),
      request({ margin: '3x' }, 5),
    ]);

    const [slowClass] = classesIn(slow.html);
    const [fastClass] = classesIn(fast.html);
    expect(slowClass).toMatch(/^t[a-z0-9]+$/);
    expect(fastClass).toMatch(/^t[a-z0-9]+$/);
    expect(slowClass).not.toBe(fastClass);

    expect(slow.collector.getRenderedClassNames()).toEqual([slowClass]);
    expect(slow.collector.getCSS()).toContain('padding: 16px');
    expect(slow.collector.getCSS()).not.toContain('margin: 24px');

    expect(fast.collector.getRenderedClassNames()).toEqual([fastClass]);
    expect(fast.collector.getCSS()).toContain('margin: 24px');
    expect(fast.collector.getCSS()).not.toContain('padding: 16px');
  });

  it("prefers a registry's collector from context", () => {
    const registry = createServerStyleCollector();
    const scoped = createServerStyleCollector();
    const html = runWithCollector(scoped, () =>
      renderToString(
        h(
          getTastySSRContext().Provider,
          { value: registry },
          h(Styled, { styles: { padding: '2x' } }),
        ),
      ),
    );

    const [className] = classesIn(html);
    expect(registry.getRenderedClassNames()).toEqual([className]);
    expect(registry.getCSS()).toContain('padding: 16px');
    expect(scoped.getRenderedClassNames()).toEqual([]);
  });
});

import { PassThrough } from 'node:stream';

import type { ReactNode } from 'react';
import { renderToPipeableStream } from 'react-dom/server';
import type { RenderToPipeableStreamOptions } from 'react-dom/server';

/** The class names an HTML string puts on elements. */
export function classesIn(html: string): string[] {
  return [...html.matchAll(/class="([^"]+)"/g)].map((match) => match[1]);
}

/** Streams `element` to the end, the way a request handler would. */
export function renderStream(
  element: ReactNode,
  options?: Pick<RenderToPipeableStreamOptions, 'nonce'>,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const stream = renderToPipeableStream(element, {
      ...options,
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

/** A promise that resolves after `ms`, to suspend a request that long. */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

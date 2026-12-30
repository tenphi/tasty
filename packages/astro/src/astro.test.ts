import { afterEach, describe, expect, it } from 'vitest';

import { computeStyles } from '@tastyle/core/src/compute-styles';
import { configure, resetConfig } from '@tastyle/core/src/config';
import type { TastyConfig } from '@tastyle/core/src/config';

import { getSSRCollector } from '@tastyle/core/src/ssr/async-storage';
import { hashAtRule } from '@tastyle/core/src/utils/hash';
import { tastyMiddleware } from './astro';

const PNG_MAGIC = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

function makeResponse(body: BodyInit | null, contentType: string): Response {
  return new Response(body, {
    status: 200,
    headers: { 'content-type': contentType },
  });
}

describe('tastyMiddleware', () => {
  afterEach(() => {
    resetConfig();
  });

  it('passes binary (non-HTML) responses through untouched', async () => {
    const onRequest = tastyMiddleware();
    const next = async () => makeResponse(PNG_MAGIC, 'image/png');

    const result = await onRequest({}, next);
    const bytes = new Uint8Array(await result.arrayBuffer());

    expect(bytes).toEqual(PNG_MAGIC);
    expect(result.headers.get('content-type')).toBe('image/png');
  });

  it('does not corrupt JSON endpoint responses', async () => {
    const onRequest = tastyMiddleware();
    const payload = JSON.stringify({ emoji: '🚀', value: 42 });
    const next = async () => makeResponse(payload, 'application/json');

    const result = await onRequest({}, next);

    expect(await result.text()).toBe(payload);
  });

  it('reads and returns HTML responses', async () => {
    const onRequest = tastyMiddleware();
    const html = '<html><head></head><body>hi</body></html>';
    const next = async () => makeResponse(html, 'text/html; charset=utf-8');

    const result = await onRequest({}, next);

    expect(await result.text()).toBe(html);
  });

  it('keeps the status and the headers of the page', async () => {
    const response = await tastyMiddleware()({}, async () => {
      computeStyles({ order: 1 });
      return new Response('<head></head>', {
        status: 404,
        statusText: 'No such book',
        headers: [
          ['content-type', 'text/html'],
          ['content-length', '13'],
          ['set-cookie', 'a=1'],
          ['set-cookie', 'b=2'],
        ],
      });
    });

    expect(response.status).toBe(404);
    expect(response.statusText).toBe('No such book');
    expect(response.headers.getSetCookie()).toEqual(['a=1', 'b=2']);
    expect(response.headers.has('content-length')).toBe(false);
  });

  it('lists the classes and the at-rules of the page', async () => {
    const onRequest = tastyMiddleware();
    let className = '';
    const response = await onRequest({}, async () => {
      ({ className } = computeStyles({
        '@counter-style': { mark: { system: 'cyclic', symbols: '"-"' } },
        order: 1,
      }));
      return makeResponse('<head></head>', 'text/html');
    });

    const rule = '@counter-style mark { system: cyclic; symbols: "-"; }';
    const html = await response.text();
    expect(html).toContain(rule);
    expect(html).toContain(`.push("${className}","${hashAtRule(rule)}")`);
  });

  it('preserves the configured nonce on injected styles', async () => {
    configure({ nonce: 'astro-nonce' });
    const onRequest = tastyMiddleware();
    const next = async () => {
      getSSRCollector()?.collectRawCSS('test', 'body { color: red; }');
      return makeResponse(
        '<html><head></head><body></body></html>',
        'text/html',
      );
    };

    const result = await onRequest({}, next);

    expect(await result.text()).toContain(
      '<style data-tastyle-ssr nonce="astro-nonce">',
    );
  });

  // It arrives after the page, so its rules would win over those of the page.
  it('leaves the CSS of the configuration of a server:defer response to the page', async () => {
    configure({ globalStyles: { body: { margin: '5px' } } });
    const onRequest = tastyMiddleware();
    const render = async (pathname: string, html: string, styled: boolean) => {
      const url = new URL(pathname, 'https://example.com');
      const response = await onRequest({ url }, async () => {
        if (styled) computeStyles({ padding: '7px' });
        return makeResponse(html, 'text/html');
      });
      return response.text();
    };

    const island = await render('/_server-islands/Cart', '<p></p>', true);
    expect(island).toContain('padding: 7px');
    expect(island).not.toContain('margin: 5px');

    const loader = `<script>fetch('/_server-islands/Cart')</script>`;
    expect(await render('/', `<head></head>${loader}`, false)).toContain(
      'margin: 5px',
    );
  });

  // Astro writes these, but no `<head>`. The charset is on a page of Markdown.
  it.each(['<!DOCTYPE html>', '<!DOCTYPE html>\n<meta charset="utf-8">'])(
    'keeps %j first in a page without a head',
    async (start) => {
      const response = await tastyMiddleware()({}, async () => {
        computeStyles({ order: 1 });
        return makeResponse(`${start}<h1>$&</h1>`, 'text/html');
      });

      const html = await response.text();
      expect(html.startsWith(`${start}<style`)).toBe(true);
      expect(html).toMatch(/<\/style><script.+<\/script><h1>\$&<\/h1>$/);
    },
  );

  it('gives the CSS of the configuration to a page without styles, not to a partial', async () => {
    configure({ tokens: { '$brand-size': '7px' } });
    const render = async (html: string) => {
      const next = async () => makeResponse(html, 'text/html');
      return (await tastyMiddleware()({}, next)).text();
    };

    const token = '--brand-size: 7px';
    expect(await render('<html><head></head></html>')).toContain(token);
    expect(await render('<!DOCTYPE html><p>Hi</p>')).toContain(token);
    expect(await render('<p>Hi</p>')).toBe('<p>Hi</p>');
  });

  it.each<[string | null, TastyConfig]>([
    ['@property --size', { properties: { $size: { syntax: '<length>' } } }],
    ['@font-face', { fontFaces: { Brand: { src: 'url(/brand.woff2)' } } }],
    ['.a { color: red', { globalStyles: { '.a': { color: 'red' } } }],
    [null, { units: { step: '7px' }, keyframes: { fade: {} } }],
  ])('writes %j for a page without styles', async (css, config) => {
    configure(config);
    const page = '<html><head></head></html>';
    const next = async () => makeResponse(page, 'text/html');
    const html = await (await tastyMiddleware()({}, next)).text();
    if (css) expect(html).toContain(css);
    else expect(html).toBe(page);
  });

  it('writes the CSS of a page once after Astro.rewrite()', async () => {
    configure({ globalStyles: { body: { margin: '5px' } } });
    const onRequest = tastyMiddleware();
    const render = (next: () => Promise<Response>) => onRequest({}, next);
    const page = `<html><head></head><script>fetch('/_server-islands/Cart')</script></html>`;

    const response = await render(() =>
      render(async () => {
        computeStyles({ order: 1 });
        return makeResponse(page, 'text/html');
      }),
    );
    const html = await response.text();
    expect(html.match(/<style/g)).toHaveLength(1);
    expect(html.match(/margin: 5px/g)).toHaveLength(1);
  });

  it('passes bodyless responses through untouched', async () => {
    const onRequest = tastyMiddleware();
    const next = async () =>
      new Response(null, { status: 204, headers: { 'x-custom': '1' } });

    const result = await onRequest({}, next);

    expect(result.status).toBe(204);
    expect(result.headers.get('x-custom')).toBe('1');
  });
});

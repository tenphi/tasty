import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { configure, resetConfig } from '@tastyle/core/src/config';
import { computeStylesWith } from '@tastyle/core/src/compute-styles';
import { createRSCCache, takeInlineCSS } from '@tastyle/core/src/rsc-cache';
import { emitGlobalStyles } from '@tastyle/core/src/style-functions/global-styles';
import { emitRawCSS } from '@tastyle/core/src/style-functions/raw-css';
import type { Styles } from '@tastyle/core/src/styles/types';
import { tasty } from './tasty';
import { renderStream } from './test/render-stream';

const styles: Styles = {
  '@property': {
    '$rsc-progress': {
      syntax: '<number>',
      inherits: false,
      initialValue: '0',
    },
  },
  '@font-face': {
    'RSC Test': [
      { src: 'url("/rsc-regular.woff2")', fontWeight: 400 },
      { src: 'url("/rsc-bold.woff2")', fontWeight: 700 },
    ],
  },
  '@counter-style': {
    'rsc-dashes': { system: 'cyclic', symbols: '"\u2014"', suffix: '" "' },
  },
  '@function': {
    '$$rsc-double': { args: ['$value'], result: '(2 * $value)' },
  },
  '@keyframes': {
    'rsc-fade': { from: { opacity: 0 }, to: { opacity: 1 } },
  },
  animation: 'rsc-fade 1s',
  opacity: '$rsc-progress',
  marginTop: '$$rsc-double(1px)',
};

describe('computeStyles RSC ancillary resources', () => {
  beforeEach(() => resetConfig());

  afterEach(() => resetConfig());

  it('emits local resources once per request cache', () => {
    const rscCache = createRSCCache();
    const scope = { getInlineCache: () => rscCache };
    const compute = () => {
      const result = computeStylesWith(styles, undefined, scope);
      const inlineStyles = result.inlineStyles!;
      return {
        ...result,
        inlineStyles,
        css: takeInlineCSS(inlineStyles, scope),
      };
    };
    const first = compute();
    const second = compute();

    expect(first.className).toMatch(/^t[a-z0-9]+/);
    expect(first.css?.match(/@property --rsc-progress/g)).toHaveLength(1);
    expect(first.css?.match(/@font-face/g)).toHaveLength(2);
    expect(first.css).toContain('/rsc-regular.woff2');
    expect(first.css).toContain('/rsc-bold.woff2');
    expect(first.css?.match(/@counter-style rsc-dashes/g)).toHaveLength(1);
    expect(first.css?.match(/@function --rsc-double/g)).toHaveLength(1);
    expect(first.css?.match(/@keyframes rsc-fade-[a-z0-9]+/g)).toHaveLength(1);

    expect(second.className).toBe(first.className);
    expect(second.css).toBeUndefined();

    // An element asks for all it needs, also when an earlier one had it.
    expect(second.inlineStyles).toHaveLength(first.inlineStyles.length);
    for (const [index, style] of second.inlineStyles.entries()) {
      expect(style).toBe(first.inlineStyles[index]);
      expect(style.href).toMatch(/^(?:t|@@?)[a-z0-9]+$/);
    }
  });

  it('forwards generated CSS through the tasty component RSC wrapper', () => {
    const Box = tasty({ styles: { display: 'flex' } });
    const html = renderToStaticMarkup(createElement(Box));

    expect(html).toMatch(
      /^<style data-precedence="tasty" data-href="(t[a-z0-9]+)">[^<]*display:\s*flex[^<]*<\/style><div class="\1"><\/div>$/,
    );
  });

  it('puts an @import first in the tag, and the other raw CSS last', () => {
    const cache = createRSCCache();
    const scope = { getInlineCache: () => cache };
    emitRawCSS('@import "a.css"; .b {}', {}, {}, scope);
    emitGlobalStyles('.a', { padding: '1px' }, {}, scope);

    expect(takeInlineCSS(cache.queue, scope)).toMatch(
      /^@import "a\.css";\n.*\.a \{ padding: 1px; \}\n \.b \{\}$/s,
    );
  });

  it('has no text that ends the tag', () => {
    const cache = createRSCCache();
    const scope = { getInlineCache: () => cache };
    const { inlineStyles } = computeStylesWith(
      { image: `url("data:image/svg+xml,<svg><style></style></svg>")` },
      undefined,
      scope,
    );

    expect(takeInlineCSS(inlineStyles, scope)).toContain(
      `url("data:image/svg+xml,<svg><style><\\/style></svg>")`,
    );
  });

  it('passes the nonce on to React, which needs it for styles too', async () => {
    configure({ nonce: 'abc' });
    const Box = tasty({ styles: { display: 'flex' } });
    const html = await renderStream(createElement(Box), {
      nonce: { style: 'abc' },
    });

    expect(html).toMatch(
      /^<style nonce="abc" data-precedence="tasty" data-href="(t[a-z0-9]+)">[^<]*display:\s*flex[^<]*<\/style><div class="\1"><\/div>$/,
    );
  });
});

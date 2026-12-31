'use client';

import { createElement } from 'react';
import type { ReactElement } from 'react';

import { getRegistryCollector, nonceStyles } from './ssr/context';

/** What the page has, by `href`. */
const known = new Set<string>();

/**
 * Puts a style of Server Components on a page with a nonce, once and for good.
 *
 * React can't: in a tag that it moves, a server leaves the nonce out, unless the
 * framework gave it one for styles, which Next.js doesn't. So `TastyRegistry`
 * writes the tag there. It renders nothing in the browser either, because React
 * doesn't move a tag inside an `<svg>` and would miss it in the HTML.
 */
export function NonceStyle({
  href,
  nonce,
  children: css = '',
}: {
  href: string;
  nonce: string;
  children?: string;
}): ReactElement | null {
  if (typeof document === 'undefined') {
    // Next.js replaces NEXT_RUNTIME with `''` for the browser, so its bundlers
    // drop this.
    if (process.env.NEXT_RUNTIME !== '') {
      const collector = getRegistryCollector();
      const styles = collector && nonceStyles.get(collector);
      if (styles) {
        styles.set(href, css);
      } else {
        // React says in development that the nonce is lost.
        return createElement(
          'style',
          { href, nonce, precedence: 'tasty' },
          css,
        );
      }
    }
  } else if (!known.has(href)) {
    known.add(href);
    if (!document.querySelector(`style[data-href~="${href}"]`)) {
      document.head.append(
        Object.assign(document.createElement('style'), {
          nonce,
          textContent: css,
        }),
      );
    }
  }
  return null;
}

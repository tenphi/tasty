/**
 * The `<style>` tags of a `tasty()` element where nothing else writes its CSS:
 * in Server Components, and on a server without a collector.
 */

import { createElement, Fragment } from 'react';
import type { ElementType, ReactElement, ReactNode } from 'react';
import { getConfig } from '@tastyle/core';
import {
  checkRequestScope,
  takeInlineCSS,
} from '@tastyle/core/internal/runtime';
import type { InlineStyle } from '@tastyle/core/internal/runtime';

import { NonceStyle } from './nonce-style';
import { requestScope } from './request-scope';
import { StyledElement } from './styled-element';

/** The tag of each style. A style belongs to one request, so its tag does too. */
const tags = new WeakMap<InlineStyle, ReactNode>();

const CLIENT_REFERENCE = Symbol.for('react.client.reference');

/**
 * An element with the tags of its styles before it.
 *
 * It is one element for a client component that gets it, to clone it or to put
 * it in a list. That can't be done for a Server Component in `as`, because only
 * a tag or a client component can be a prop of a client component. Its tags are
 * next to it.
 *
 * The number of tags can change from one request to the next. So they are one
 * array: the element keeps its position, and React keeps its state.
 */
export function createStyledElement(
  type: ElementType,
  props: Record<string, unknown>,
  styles: readonly InlineStyle[],
): ReactElement {
  const tastyTags = renderInlineStyles(styles);
  const isClient =
    typeof type === 'string' ||
    (type as { $$typeof?: symbol }).$$typeof === CLIENT_REFERENCE;

  // The tags come before the children, which refer to them in the payload.
  return isClient
    ? createElement(StyledElement, {
        // As a prop, a client component would hold up this element until its
        // script has loaded. As the type of an element, it doesn't.
        tastyType: typeof type === 'string' ? type : createElement(type),
        tastyTags,
        ...props,
      })
    : createElement(Fragment, null, tastyTags, createElement(type, props));
}

/**
 * React moves a `<style>` with `href` and `precedence` to the `<head>`, keeps
 * one for each `href` and never removes it. So every element renders the styles
 * of its classes, and none depends on another one to stay in the page.
 *
 * Global rules stay next to the element. They apply to the page that it is on,
 * and have to go away with it.
 */
function renderInlineStyles(styles: readonly InlineStyle[]): ReactNode[] {
  checkRequestScope(requestScope);

  const { nonce } = getConfig();
  const styleTags: ReactNode[] = [];
  const fresh = new Set<ReactNode>();
  const inPlace: InlineStyle[] = [];

  for (const style of styles) {
    const { href, css } = style;

    if (!href) {
      inPlace.push(style);
    } else if (tags.has(style)) {
      styleTags.push(tags.get(style));
    } else {
      const tag = nonce
        ? createElement(NonceStyle, { key: href, href, nonce }, css)
        : createElement('style', { key: href, href, precedence: 'tasty' }, css);
      tags.set(style, tag);
      fresh.add(tag);
    }
  }

  // The payload of Server Components has an element once. After that it refers
  // to it by its path from the start of a row, which is long in a deep page. A
  // Set gets a row of its own, so the path is short: `$a:0`.
  if (fresh.size > 0) styleTags.push(fresh);

  const css = takeInlineCSS(inPlace, requestScope);
  if (css) {
    styleTags.push(
      createElement('style', {
        key: 'tasty',
        'data-tasty-rsc': '',
        nonce,
        dangerouslySetInnerHTML: { __html: css },
      }),
    );
  }

  return styleTags;
}

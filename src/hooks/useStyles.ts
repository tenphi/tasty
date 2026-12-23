import React from 'react';

import { computeStyles } from '@tastyle/core';
import type { Styles } from '@tastyle/core';
import {
  checkRequestScope,
  getRSCCache,
  queueRSCCSS,
} from '@tastyle/core/internal/runtime';
import type { ServerStyleCollector } from '@tastyle/core/ssr';

import { getTastySSRContext } from '../ssr/context';

/**
 * The collector `TastyRegistry` provides through context, or `undefined`
 * without one. `undefined` lets `computeStyles()` look the collector up as
 * `tasty()` does (`runWithCollector()`, Astro); `null` would skip that lookup
 * and leave the server render unstyled. React's `react-server` build has no
 * `useContext` (nor any context to read), so a Server Component skips the
 * context. Chosen once per module, so the hook order of a component never
 * changes.
 */
const useContextCollector: () => ServerStyleCollector | undefined =
  typeof React.useContext === 'function'
    ? () => React.useContext(getTastySSRContext()) ?? undefined
    : () => undefined;

export interface UseStylesResult {
  /**
   * Generated className(s) to apply to the element.
   * Can be empty string if no styles are provided.
   * With chunking enabled, may contain multiple space-separated class names.
   */
  className: string;
}

/**
 * Hook to generate CSS classes from Tasty styles.
 * Thin wrapper around `computeStyles()` that adds React context-based
 * SSR collector discovery for backward compatibility with TastyRegistry.
 * Without a registry it finds the collector as `computeStyles()` does, such
 * as the one `runWithCollector()` binds.
 *
 * Works in Server Components too. There, like the other style functions, it
 * cannot emit CSS itself: the next `tasty()` element in the tree emits it, so
 * render one after it.
 *
 * @example
 * ```tsx
 * function MyComponent() {
 *   const { className } = useStyles({
 *     padding: '2x',
 *     fill: '#purple',
 *     radius: '1r',
 *   });
 *
 *   return <div className={className}>Styled content</div>;
 * }
 * ```
 */
export function useStyles(
  styles: Styles | undefined,
  options?: { root?: Document | ShadowRoot },
): UseStylesResult {
  const result = computeStyles(styles, {
    ssrCollector: useContextCollector(),
    root: options?.root,
  });

  // RSC: the CSS comes back for an inline <style>, which only a tasty()
  // element renders. Queue it for the next one, as the other style functions
  // do, rather than drop it with the result.
  if (result.css) {
    checkRequestScope();
    queueRSCCSS(getRSCCache(), result.css);
    return { className: result.className };
  }

  return result;
}

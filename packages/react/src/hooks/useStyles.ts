import type { Styles } from '@tastyle/core';
import { queueRSCCSS } from '@tastyle/core/internal/runtime';

import { computeStyles, requestScope } from '../request-scope';

export interface UseStylesResult {
  /**
   * Generated className(s) to apply to the element.
   * Can be empty string if no styles are provided.
   * With chunking enabled, may contain multiple space-separated class names.
   */
  className: string;
}

/**
 * Generates the class names of a styles object. The same as
 * `computeStyles()`, except in Server Components.
 *
 * There, like the other style functions, it cannot emit CSS itself: the next
 * `tasty()` element in the tree emits it, so render one after it.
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
  const result = computeStyles(styles, options);

  // RSC: the CSS comes back for an inline <style>, which only a tasty()
  // element renders. Queue it for the next one, as the other style functions
  // do, rather than drop it with the result.
  if (result.css) {
    queueRSCCSS(result.css, requestScope);
    return { className: result.className };
  }

  return result;
}

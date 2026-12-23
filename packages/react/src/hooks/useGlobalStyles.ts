import type { Styles } from '@tastyle/core';
import { emitGlobalStyles } from '@tastyle/core/internal/runtime';
import type { GlobalStylesOptions } from '@tastyle/core/internal/runtime';

import { requestScope } from '../request-scope';

/**
 * Inject global styles for a given selector.
 * Useful for styling elements by selector without generating classNames.
 *
 * SSR-aware: when a ServerStyleCollector is available, CSS is collected
 * during the render phase instead of being injected into the DOM.
 *
 * Works in all environments: client, SSR with collector, and React Server Components.
 *
 * Injected styles are permanent — they are not cleaned up on component unmount.
 * Use the `id` option for update tracking when styles change over the
 * component lifecycle.
 *
 * Update tracking is per-slot and per-root: a slot (`id`, or the selector when
 * no `id` is given) holds exactly one injection per `root`. Changing the styles
 * replaces it; rendering styles that produce no CSS clears it.
 *
 * @param selector - CSS selector to apply styles to (e.g., '.my-class', ':root', 'body')
 * @param styles - Tasty styles object
 * @param options - Optional settings including `id` for update tracking
 *
 * @example
 * ```tsx
 * function MyComponent() {
 *   useGlobalStyles('.card', {
 *     padding: '2x',
 *     radius: '1r',
 *     fill: '#white',
 *   });
 *
 *   return <div className="card">Content</div>;
 * }
 * ```
 */
export function useGlobalStyles(
  selector: string,
  styles?: Styles,
  options?: GlobalStylesOptions,
): void {
  emitGlobalStyles(selector, styles, options, requestScope);
}

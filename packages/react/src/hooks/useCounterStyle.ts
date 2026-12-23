import type { CounterStyleDescriptors } from '@tastyle/core';
import { emitCounterStyle } from '@tastyle/core/internal/runtime';
import type { CounterStyleOptions } from '@tastyle/core/internal/runtime';

import { requestScope } from '../request-scope';

/**
 * Inject a CSS @counter-style rule and return the generated name.
 * Permanent — no cleanup on unmount. Deduplicates by name.
 *
 * Works in all environments: client, SSR with collector, and React Server Components.
 *
 * @example Basic usage
 * ```tsx
 * function EmojiList() {
 *   const styleName = useCounterStyle({
 *     system: 'cyclic',
 *     symbols: '"👍"',
 *     suffix: '" "',
 *   }, { name: 'thumbs' });
 *
 *   return (
 *     <ol style={{ listStyleType: styleName }}>
 *       <li>First</li>
 *       <li>Second</li>
 *     </ol>
 *   );
 * }
 * ```
 *
 */
export function useCounterStyle(
  descriptors: CounterStyleDescriptors,
  options?: CounterStyleOptions,
): string {
  return emitCounterStyle(descriptors, options, requestScope);
}

import type { KeyframesSteps } from '@tastyle/core';
import { emitKeyframes } from '@tastyle/core/internal/runtime';
import type { KeyframesOptions } from '@tastyle/core/internal/runtime';

import { requestScope } from '../request-scope';

/**
 * Inject CSS @keyframes and return the generated animation name.
 * Without a `name`, the same steps always give the same name, on the server and
 * in the browser.
 *
 * Works in all environments: client, SSR with collector, and React Server Components.
 *
 * Passing `name` claims a slot owned by that one call site (like `useRawCSS`'s
 * `id`): when its steps change, the previous injection is disposed and the name
 * is reused, so the rules don't accumulate. Anonymous keyframes are permanent
 * and shared by content.
 *
 * @example Basic usage - steps object is the dependency
 * ```tsx
 * function MyComponent() {
 *   const bounce = useKeyframes({
 *     '0%': { transform: 'scale(1)' },
 *     '50%': { transform: 'scale(1.1)' },
 *     '100%': { transform: 'scale(1)' },
 *   });
 *
 *   return <div style={{ animation: `${bounce} 1s infinite` }}>Bouncing</div>;
 * }
 * ```
 *
 * @example With custom name
 * ```tsx
 * function MyComponent() {
 *   const fadeIn = useKeyframes(
 *     { from: { opacity: 0 }, to: { opacity: 1 } },
 *     { name: 'fadeIn' }
 *   );
 *
 *   return <div style={{ animation: `${fadeIn} 0.3s ease-out` }}>Fading in</div>;
 * }
 * ```
 *
 * @example Factory function with dependencies
 * ```tsx
 * function MyComponent({ scale }: { scale: number }) {
 *   const pulse = useKeyframes(
 *     () => ({
 *       '0%': { transform: 'scale(1)' },
 *       '100%': { transform: `scale(${scale})` },
 *     }),
 *     [scale]
 *   );
 *
 *   return <div style={{ animation: `${pulse} 1s infinite` }}>Pulsing</div>;
 * }
 * ```
 */

// Overload 1: Static steps object
export function useKeyframes(
  steps: KeyframesSteps,
  options?: KeyframesOptions,
): string;

// Overload 2: Factory function with dependencies
export function useKeyframes(
  factory: () => KeyframesSteps,
  deps: readonly unknown[],
  options?: KeyframesOptions,
): string;

// Implementation
export function useKeyframes(
  stepsOrFactory: KeyframesSteps | (() => KeyframesSteps),
  depsOrOptions?: readonly unknown[] | KeyframesOptions,
  options?: KeyframesOptions,
): string {
  return emitKeyframes(stepsOrFactory, depsOrOptions, options, requestScope);
}

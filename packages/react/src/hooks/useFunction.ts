import type { FunctionDefinition } from '@tastyle/core';
import { emitFunction } from '@tastyle/core/internal/runtime';
import type { FunctionOptions } from '@tastyle/core/internal/runtime';

import { requestScope } from '../request-scope';

export type UseFunctionOptions = FunctionOptions;

/**
 * Register a CSS @function (custom function).
 *
 * @function rules are global and persistent once defined. The hook ensures the
 * function is only registered once per root (deduplicated by function name).
 *
 * Accepts tasty token syntax for the function name:
 * - `$$name` → defines `--name` (matches the call site `$$name(...)`)
 * - `$name` / `--name` → also accepted
 *
 * Works in all environments: client, SSR with collector, and React Server Components.
 *
 * @param name - The function name token (`$$name`, `$name`, or `--name`)
 * @param definition - Function definition (args, returns, result, local vars)
 *
 * Call the function through the Tasty DSL, not a raw `style` prop: an inline
 * `style` value reaches the browser unparsed, so the `$$name(...)` sugar is never
 * expanded and `polyfills.functions` cannot rewrite it either.
 *
 * @example
 * ```tsx
 * const Box = tasty({ styles: { marginTop: '$$negative(10px)' } });
 *
 * function Layout() {
 *   useFunction('$$negative', { args: ['$value'], result: '(-1 * $value)' });
 *   return <Box />;
 * }
 * ```
 */
export function useFunction(
  name: string,
  definition: FunctionDefinition,
  options?: UseFunctionOptions,
): void {
  emitFunction(name, definition, options, requestScope);
}

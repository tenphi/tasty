import type { PropertyOptions } from '@tastyle/core';
import { emitProperty } from '@tastyle/core/internal/runtime';

import { requestScope } from '../request-scope';

/**
 * Options for {@link useProperty}. Extends the shared {@link PropertyOptions}
 * (which is `PropertyDefinition` plus an optional injection `root`).
 */
export type UsePropertyOptions = PropertyOptions;

/**
 * Register a CSS @property custom property.
 * This enables advanced features like animating custom properties.
 *
 * Note: @property rules are global and persistent once defined.
 * The function ensures the property is only registered once per root.
 *
 * The name is a token:
 * - `$name` → defines `--name`
 * - `#name` → defines `--name-color` (auto-sets syntax: '<color>', defaults initialValue: 'transparent')
 *
 * Works in all environments: client, SSR with collector, and React Server Components.
 *
 * @param name - The property token: `$name` or `#name`
 * @param options - Property configuration
 *
 * @example Basic property with token syntax
 * ```tsx
 * function Spinner() {
 *   useProperty('$rotation', {
 *     syntax: '<angle>',
 *     inherits: false,
 *     initialValue: '0deg',
 *   });
 *
 *   return <div className="spinner" />;
 * }
 * ```
 *
 * @example Color property with token syntax (auto-sets syntax)
 * ```tsx
 * function MyComponent() {
 *   useProperty('#theme', {
 *     initialValue: 'red', // syntax: '<color>' is auto-set
 *   });
 *
 *   // Now --theme-color can be animated with CSS transitions
 *   return <div style={{ '--theme-color': 'blue' } as React.CSSProperties}>Colored</div>;
 * }
 * ```
 */
export function useProperty(name: string, options?: UsePropertyOptions): void {
  emitProperty(name, options, requestScope);
}

import type { FontFaceInput } from '@tastyle/core';
import { emitFontFace } from '@tastyle/core/internal/runtime';
import type { FontFaceOptions } from '@tastyle/core/internal/runtime';

import { requestScope } from '../request-scope';

/**
 * Inject CSS @font-face rules.
 * Permanent — no cleanup on unmount. Deduplicates by content hash.
 *
 * Works in all environments: client, SSR with collector, and React Server Components.
 *
 * @param family - The font-family name
 * @param input - Single descriptor object or array of descriptors (for multiple weights/styles)
 * @param options - Optional settings (e.g. Shadow DOM root)
 *
 * @example Single weight
 * ```tsx
 * function App() {
 *   useFontFace('Brand Sans', {
 *     src: 'url("/fonts/brand-sans.woff2") format("woff2")',
 *     fontWeight: '400 700',
 *     fontDisplay: 'swap',
 *   });
 *
 *   return <div style={{ fontFamily: '"Brand Sans", sans-serif' }}>Hello</div>;
 * }
 * ```
 *
 * @example Multiple weights
 * ```tsx
 * function App() {
 *   useFontFace('Brand Sans', [
 *     { src: 'url("/fonts/brand-regular.woff2") format("woff2")', fontWeight: 400, fontDisplay: 'swap' },
 *     { src: 'url("/fonts/brand-bold.woff2") format("woff2")', fontWeight: 700, fontDisplay: 'swap' },
 *   ]);
 *
 *   return <div style={{ fontFamily: '"Brand Sans", sans-serif' }}>Hello</div>;
 * }
 * ```
 */
export function useFontFace(
  family: string,
  input: FontFaceInput,
  options?: FontFaceOptions,
): void {
  emitFontFace(family, input, options, requestScope);
}

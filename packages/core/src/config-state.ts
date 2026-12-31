/**
 * Minimal configuration state shared by the style engine, zero-runtime
 * extractor, and runtime configuration module. Keeping it independent
 * prevents pure rendering code from importing the full injector graph.
 */

import type { TastyConfig } from './config';

let stylesGenerated = false;
let globalPolyfills: { functions?: boolean } | null = null;

const GTKEY_POLYFILLS = '__tastyle_cfg_polyfills__';

/** Where the module graphs share what `configure({ properties })` got. */
export const GTKEY_PROPERTIES = '__tastyle_cfg_properties__';

export function hasStylesGenerated(): boolean {
  return stylesGenerated;
}

/** Mark the lock and report whether this call changed it. */
export function markStylesGeneratedState(): boolean {
  if (stylesGenerated) return false;
  stylesGenerated = true;
  return true;
}

export function resetStylesGeneratedState(): void {
  stylesGenerated = false;
}

/**
 * What the app passed to `configure()`, in order. The compiler can run in the
 * process of a server that renders the app. It replaces what these configured,
 * and applies them again when it is done.
 */
export const runtimeConfigs: Partial<TastyConfig>[] = [];

/** Whether the CSS `@function` inline-expansion polyfill is enabled. */
export function isFunctionsPolyfillEnabled(): boolean {
  const shared = (globalThis as Record<string, unknown>)[GTKEY_POLYFILLS] as
    { functions?: boolean } | undefined;
  return (globalPolyfills ?? shared)?.functions === true;
}

export function setGlobalPolyfillsState(polyfills: {
  functions?: boolean;
}): void {
  globalPolyfills = { ...(globalPolyfills ?? {}), ...polyfills };
  (globalThis as Record<string, unknown>)[GTKEY_POLYFILLS] = globalPolyfills;
}

export function resetGlobalPolyfillsState(): void {
  globalPolyfills = null;
  delete (globalThis as Record<string, unknown>)[GTKEY_POLYFILLS];
}

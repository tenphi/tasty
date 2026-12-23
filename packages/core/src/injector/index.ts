import {
  getConfig,
  getGlobalInjector,
  getNamePrefix,
  isTestEnvironment,
  markStylesGenerated,
} from '../config';
import type { StyleResult } from '../pipeline';
import { tastyClassRegex } from '../utils/name-prefix';

import { StyleInjector } from './injector';
import type {
  CounterStyleDescriptors,
  FontFaceDescriptors,
  FunctionDefinition,
  GCOptions,
  GlobalInjectResult,
  InjectOptions,
  InjectResult,
  KeyframesResult,
  KeyframesSteps,
  PropertyOptions,
  StyleInjectorConfig,
} from './types';

/**
 * Inject styles and return className with dispose function
 */
export function inject(
  rules: StyleResult[],
  options?: InjectOptions,
): InjectResult {
  const injector = getGlobalInjector();

  markStylesGenerated();

  return injector.inject(rules, options);
}

/**
 * Inject global rules that should not reserve tasty class names
 */
export function injectGlobal(
  rules: StyleResult[],
  options?: { root?: Document | ShadowRoot },
): GlobalInjectResult {
  return getGlobalInjector().injectGlobal(rules, options);
}

/**
 * Inject raw CSS text directly without parsing
 * This is a low-overhead method for injecting raw CSS that doesn't need tasty processing.
 * The CSS is inserted into a separate style element to avoid conflicts with tasty's chunking.
 *
 * @example
 * ```tsx
 * // Inject raw CSS
 * const { dispose } = injectRawCSS(`
 *   body { margin: 0; padding: 0; }
 *   .my-class { color: red; }
 * `);
 *
 * // Later, remove the injected CSS
 * dispose();
 * ```
 */
export function injectRawCSS(
  css: string,
  options?: { root?: Document | ShadowRoot },
): { dispose: () => void } {
  return getGlobalInjector().injectRawCSS(css, options);
}

/**
 * Get raw CSS text for SSR
 */
export function getRawCSSText(options?: {
  root?: Document | ShadowRoot;
}): string {
  return getGlobalInjector().getRawCSSText(options);
}

/**
 * Inject keyframes and return object with toString() and dispose()
 */
export function keyframes(
  steps: KeyframesSteps,
  nameOrOptions?: string | { root?: Document | ShadowRoot; name?: string },
): KeyframesResult {
  return getGlobalInjector().keyframes(steps, nameOrOptions);
}

/**
 * Define a CSS @property custom property.
 * This enables advanced features like animating custom properties.
 *
 * Note: @property rules are global and persistent once defined.
 * Re-registering the same property name is a no-op.
 *
 * @param name - The custom property name (must start with --)
 * @param options - Property configuration
 *
 * @example
 * ```ts
 * // Define a color property that can be animated
 * property('--my-color', {
 *   syntax: '<color>',
 *   initialValue: 'red',
 * });
 *
 * // Define an angle property
 * property('--rotation', {
 *   syntax: '<angle>',
 *   inherits: false,
 *   initialValue: '0deg',
 * });
 * ```
 */
export function property(name: string, options?: PropertyOptions): void {
  return getGlobalInjector().property(name, options);
}

/**
 * Check if a CSS @property has already been defined
 *
 * @param name - The custom property name to check
 * @param options - Options including root
 */
export function isPropertyDefined(
  name: string,
  options?: { root?: Document | ShadowRoot },
): boolean {
  return getGlobalInjector().isPropertyDefined(name, options);
}

/**
 * Inject a CSS @font-face rule.
 *
 * Permanent and global — no dispose or ref-counting.
 * Deduplicates by content hash (family + descriptors).
 */
export function fontFace(
  family: string,
  descriptors: FontFaceDescriptors,
  options?: { root?: Document | ShadowRoot },
): void {
  return getGlobalInjector().fontFace(family, descriptors, options);
}

/**
 * Inject a CSS @counter-style rule.
 *
 * Permanent and global — no dispose or ref-counting. Deduplicates by name and
 * overrides an existing rule by default. Pass `weak: true` for global
 * `configure()` definitions, which never clobber an existing rule.
 */
export function counterStyle(
  name: string,
  descriptors: CounterStyleDescriptors,
  options?: { root?: Document | ShadowRoot; weak?: boolean },
): void {
  return getGlobalInjector().counterStyle(name, descriptors, options);
}

/**
 * Inject a CSS @function rule (custom function).
 *
 * Permanent and global — no dispose or ref-counting. Deduplicates by function
 * name and overrides an existing rule by default. Pass `weak: true` for global
 * `configure()` definitions, which never clobber an existing rule.
 *
 * @param name - The function name (`$$name`, `$name`, or `--name`)
 * @param definition - Function definition (args, returns, result, local vars)
 *
 * @example
 * ```ts
 * func('$$negative', { args: ['$value'], result: '(-1 * $value)' });
 * ```
 */
export function func(
  name: string,
  definition: FunctionDefinition,
  options?: { root?: Document | ShadowRoot; weak?: boolean },
): void {
  return getGlobalInjector().func(name, definition, options);
}

/**
 * Get the CSS text of every sheet the injector holds. Reads the live
 * stylesheets, so it needs a DOM: on the server, collect CSS with
 * `ServerStyleCollector` from `@tastyle/react/ssr` instead.
 */
export function getCSSText(options?: { root?: Document | ShadowRoot }): string {
  return getGlobalInjector().getCSSText(options);
}

/**
 * Collect only CSS used by a rendered subtree (like jest-styled-components).
 * Pass the container returned by render(...).
 */
export function getCSSTextForNode(
  node: ParentNode | Element | DocumentFragment,
  options?: { root?: Document | ShadowRoot },
): string {
  // Collect tasty-generated class names from the subtree using the
  // configured namePrefix (default `'t'`).
  const classRegex = tastyClassRegex(getNamePrefix());
  const classSet = new Set<string>();

  const readClasses = (el: Element) => {
    const cls = el.getAttribute('class');
    if (!cls) return;
    for (const token of cls.split(/\s+/)) {
      if (classRegex.test(token)) classSet.add(token);
    }
  };

  // Include node itself if it's an Element
  if ((node as Element).getAttribute) {
    readClasses(node as Element);
  }
  // Walk descendants
  const elements = (node as ParentNode).querySelectorAll
    ? (node as ParentNode).querySelectorAll('[class]')
    : ([] as unknown as NodeListOf<Element>);
  if (elements) elements.forEach(readClasses);

  return getGlobalInjector().getCSSTextForClasses(classSet, options);
}

/**
 * Take a reference on local `@keyframes` under the deterministic names the
 * caller resolved, and report which entry holds each. Pair with
 * `ownKeyframes()` once the rules exist to inspect.
 */
export function holdKeyframes(
  steps: Record<string, KeyframesSteps>,
  names: Map<string, string>,
  options?: { root?: Document | ShadowRoot },
): Map<string, string> {
  return getGlobalInjector().holdKeyframes(steps, names, options);
}

/**
 * Record that a class animates these keyframes, so the reference is released
 * when the last such class is collected.
 */
export function ownKeyframes(
  key: string,
  className: string,
  options?: { root?: Document | ShadowRoot },
): void {
  getGlobalInjector().ownKeyframes(key, className, options);
}

/**
 * Remove every injected rule that is neither in the DOM nor held by an
 * outstanding `inject()` handle. Equivalent to `gc({ force: true })`.
 */
export function cleanup(root?: Document | ShadowRoot): void {
  return getGlobalInjector().cleanup(root);
}

/**
 * Count a render, so that a collection pass is scheduled every
 * `gc.touchInterval` of them. Used internally by computeStyles and tasty().
 *
 * @deprecated The class name is ignored — collection asks the DOM what is
 * rendered rather than recording usage per class. The argument is kept so
 * existing calls still compile.
 */
export function touch(
  className: string,
  options?: { root?: Document | ShadowRoot },
): void {
  if (!getConfig().gc) return;
  getGlobalInjector().touch(className, options);
}

/**
 * Synchronous garbage collection of unused styles — those no element carries
 * and no `inject()` handle references. Evicts the oldest ones once they exceed
 * capacity. With `{ force: true }`, removes all of them regardless of capacity.
 *
 * @returns Number of styles evicted.
 */
export function gc(options?: GCOptions): number {
  return getGlobalInjector().gc(options);
}

/**
 * Get the global injector instance for debugging
 */
export const injector = {
  get instance() {
    return getGlobalInjector();
  },
};

/**
 * Destroy all resources and clean up
 */
export function destroy(root?: Document | ShadowRoot): void {
  return getGlobalInjector().destroy(root);
}

/**
 * Create a new isolated injector instance
 */
export function createInjector(
  config: Partial<StyleInjectorConfig> = {},
): StyleInjector {
  const defaultConfig = getConfig();

  const fullConfig: StyleInjectorConfig = {
    ...defaultConfig,
    // Auto-enable forceTextInjection in test environments
    forceTextInjection: config.forceTextInjection ?? isTestEnvironment(),
    ...config,
  };

  return new StyleInjector(fullConfig);
}

// Re-export types
export type {
  StyleInjectorConfig,
  InjectionMode,
  InjectOptions,
  InjectResult,
  DisposeFunction,
  RuleInfo,
  SheetInfo,
  RootRegistry,
  StyleRule,
  StyleUsage,
  KeyframesInfo,
  KeyframesResult,
  KeyframesSteps,
  KeyframesCacheEntry,
  CacheMetrics,
  RawCSSResult,
  PropertyDefinition,
  PropertyOptions,
  FontFaceDescriptors,
  FontFaceInput,
  CounterStyleDescriptors,
  FunctionDefinition,
  FunctionParameter,
  GCConfig,
  GCOptions,
} from './types';

export { flushStyles, hasPendingStyleWrites, resetStyleBatch } from './batch';
export type { QueuedWrite } from './batch';
export { StyleInjector } from './injector';
export { SheetManager } from './sheet-manager';
export { ChunkSheetRegistry, chunkSheetRegistry } from './chunk-sheet-registry';

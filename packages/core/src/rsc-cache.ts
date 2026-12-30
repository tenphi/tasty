/**
 * The cache of one request for CSS that is returned inline instead of written
 * to a page or a collector, as in React Server Components.
 *
 * `computeStyles()` and the style functions share it: what the style functions
 * add to it comes back from the next `computeStyles()` call, for the `<style>`
 * tag of that element.
 *
 * Core does not know what a request is. The framework passes a `RequestScope`.
 */

import { getNamePrefix } from './config';
import {
  hasAutoPropertyTypes,
  inferProperties,
  resolveProperty,
} from './config-resources';
import type { KeyframesSteps } from './injector/types';
import type { StyleResult } from './pipeline';
import { createPropertyGraph } from './properties/infer-types';
import type { InferenceRule, PropertyGraph } from './properties/infer-types';
import { getConfiguredStyles } from './ssr/collect-at-rules';
import type { ServerStyleCollector } from './ssr/collector';
import { formatAtRules } from './ssr/format-at-rules';
import { formatKeyframesSteps } from './ssr/format-keyframes';
import { formatPropertyRule, formatPropertyTypes } from './ssr/format-property';
import { formatRules } from './ssr/format-rules';
import { getRegisteredSSRCollector } from './ssr/ssr-collector-ref';
import type { Styles } from './styles/types';
import { hashAtRule, hashString } from './utils/hash';
import { makeClassName } from './utils/name-prefix';
import { joinCSS, toTagText } from './utils/raw-css';
import { warnNameConflict, warnOnceDev } from './utils/warnings';

/** CSS for a `<style>` tag. */
export interface InlineStyle {
  /**
   * Stands for the CSS: the class name of its rules, or a hash. A page needs one
   * tag for each `href`, and it can keep that tag for good, because the CSS does
   * nothing until something names it.
   *
   * Global rules have none. They apply to the page that asked for them, so they
   * have to go when it goes. The same is true of an at-rule that a style
   * function writes under a name its caller chose: another page can use that
   * name for another rule.
   */
  href?: string;
  css: string;
  /** The `@property` rules for the types that its values show. */
  types?: readonly InlineStyle[];
  /** Raw CSS, which comes last in its tag. */
  isRaw?: boolean;
}

/** One that stays in the cache of a request. */
type CachedStyle = InlineStyle & { href: string };

export interface RSCStyleCache {
  /** The styles with an `href`, by the cache key of a class or of an at-rule. */
  styles: Map<string, CachedStyle>;
  /** Those of them that {@link takeInlineCSS} returned. */
  taken: Set<InlineStyle>;
  /** The last `@keyframes` rule under each name that its author chose. */
  namedKeyframes: Map<string, string>;
  /** Set by {@link rscPropertyTypes}: raw CSS doesn't load the style engine. */
  propertyGraph?: PropertyGraph;
  emittedKeys: Set<string>;
  /** What the next `computeStyles()` returns besides its own styles. */
  queue: InlineStyle[];
  /** Maps dedup key -> its slot in `queue`, so slot-keyed CSS can be replaced. */
  keyToIndex: Map<string, number>;
  /** Set once {@link checkRequestScope} has looked at this cache. */
  scopeChecked?: boolean;
}

export const createRSCCache = (): RSCStyleCache => ({
  styles: new Map(),
  taken: new Set(),
  namedKeyframes: new Map(),
  emittedKeys: new Set(),
  queue: [],
  keyToIndex: new Map(),
});

/**
 * What a framework tells core about the request that renders now. Core asks
 * again for every style, because requests overlap.
 */
export interface RequestScope {
  /**
   * The cache for CSS that is returned inline. Without this function every call
   * gets a new cache.
   */
  getInlineCache?(): RSCStyleCache;
  /**
   * The collector of the server render that this call is a part of. Nothing
   * where there is none: in the browser, and outside a render. It must not
   * throw there. Core then takes the collector that `runWithCollector()` bound.
   */
  getCollector?(): ServerStyleCollector | null | undefined;
}

export function getInlineCache(scope?: RequestScope): RSCStyleCache {
  return scope?.getInlineCache?.() ?? createRSCCache();
}

/** The collector of the framework, which is nearer than a bound one, comes first. */
export function getCollector(
  scope?: RequestScope,
): ServerStyleCollector | null {
  return scope?.getCollector?.() ?? getRegisteredSSRCollector();
}

let requestScopeMissing = false;

/**
 * Warn, once and in development, when server rendering finds no request scope:
 * no SSR collector, and another inline cache each time. That is React's standard
 * build — Astro without `tastyIntegration()`, a client component server
 * rendered without `TastyRegistry`, or a style function called outside a
 * render — where `React.cache` only caches in Server Components. Each call then
 * gets a fresh cache, so nothing emits the configured globals (tokens,
 * `@property` defaults such as `--gap`, `globalStyles`, `@font-face`) or the CSS
 * of the standalone style functions. Only the CSS of `tasty()` elements arrives.
 *
 * Nothing here can stand in for the missing scope: a cache shared beyond one
 * call would leak between requests, or lose CSS rendered into a Suspense
 * boundary that falls back.
 *
 * Called from rendering only (`tasty()`, `useStyles()`, the style functions). A
 * script calling `computeStyles()` directly gets the CSS back and owns emitting
 * it.
 */
export function checkRequestScope(scope?: RequestScope): void {
  if (requestScopeMissing) return;

  const rscCache = getInlineCache(scope);
  if (rscCache.scopeChecked) return;
  rscCache.scopeChecked = true;

  if (getInlineCache(scope) === rscCache) return;

  // Whether a framework has a request scope does not change at runtime, so one
  // miss settles it.
  requestScopeMissing = true;
  warnOnceDev(
    'rsc-request-scope',
    'Server rendering without a style collector, outside React Server Components. ' +
      'Configured globals (tokens, @property defaults such as --gap, globalStyles, ' +
      '@font-face) and the CSS of useStyles(), useGlobalStyles(), useRawCSS() and the ' +
      'other style functions are not emitted. Use tastyIntegration() in Astro, ' +
      'TastyRegistry in Next.js, or runWithCollector() elsewhere.',
  );
}

/** The class of a chunk, with its CSS and the types that its rules show. */
export function rscClassStyle(
  rscCache: RSCStyleCache,
  cacheKey: string,
  rules: StyleResult[],
): CachedStyle {
  let style = rscCache.styles.get(cacheKey);

  if (!style) {
    // Content-hash ensures stable names across all environments (RSC, SSR, client),
    // enabling cross-environment dedup and preventing class collisions.
    const className = makeClassName(getNamePrefix(), hashString(cacheKey));
    style = {
      href: className,
      css: formatRules(rules, className),
      types: rscPropertyTypes(rscCache, rules),
    };
    rscCache.styles.set(cacheKey, style);
  }

  return style;
}

/**
 * An at-rule that can stay, such as `@keyframes`. The first one of a key wins.
 *
 * @param isNameHashed - Whether its name stands for its content. The browser
 *   then finds its own rule by the `href` and doesn't write it again. Another
 *   name can have a rule that comes later on the page, so the `href` gets a
 *   second `@`, which the browser doesn't look for.
 */
export function rscAtRuleStyle(
  rscCache: RSCStyleCache,
  key: string,
  getCSS: () => string,
  isNameHashed = false,
): CachedStyle {
  let style = rscCache.styles.get(key);

  if (!style) {
    const css = getCSS();
    style = { href: (isNameHashed ? '' : '@') + hashAtRule(css), css };
    rscCache.styles.set(key, style);
  }

  return style;
}

/** A `@keyframes` rule under a name that its author chose. */
export function rscKeyframes(
  rscCache: RSCStyleCache,
  name: string,
  steps: KeyframesSteps,
): InlineStyle {
  const { css, declarations } = formatKeyframesSteps(steps);
  return {
    css: `@keyframes ${name} { ${css} }`,
    types: rscPropertyTypes(rscCache, [{ declarations }]),
  };
}

/** A `@keyframes` rule under a name that stands for its steps. */
export function rscHashedKeyframes(
  rscCache: RSCStyleCache,
  name: string,
  steps: KeyframesSteps,
): CachedStyle {
  const key = `__kf:${name}`;
  let style = rscCache.styles.get(key);

  if (!style) {
    const { css, types } = rscKeyframes(rscCache, name, steps);
    style = rscAtRuleStyle(rscCache, key, () => css, true);
    style.types = types;
  }

  return style;
}

/**
 * The `@property` rules for the types that the values in `rules` show. A
 * property that has a rule comes with it: the element that brought it can be in
 * a Suspense fallback, which React removes.
 */
export function rscPropertyTypes(
  rscCache: RSCStyleCache,
  rules: readonly InferenceRule[],
): CachedStyle[] | undefined {
  if (!rules.some(({ declarations }) => declarations?.includes('--'))) return;
  if (!hasAutoPropertyTypes()) return;

  const configured = getConfiguredStyles();
  const types = new Set<CachedStyle>();
  inferProperties(
    rules,
    (rscCache.propertyGraph ??= createPropertyGraph(() => configured.graph)),
    (name) => {
      const defined = rscCache.styles.get(`__property:${name}`);
      const first = defined ?? rscCache.styles.get(`__untyped:${name}`);
      if (first) types.add(first);
      return defined || configured.properties.has(name)
        ? 'definition'
        : (first?.css ?? configured.types.get(name));
    },
    (name, definition) => {
      const css = formatPropertyRule(name, definition);
      const kind = definition.syntax === '*' ? 'untyped' : 'type';
      types.add(
        rscAtRuleStyle(rscCache, `__${kind}:${name}`, () =>
          formatPropertyTypes([css]),
        ),
      );
    },
  );

  return types.size > 0 ? [...types] : undefined;
}

/**
 * The rule for a name that the author of a `@counter-style` or a `@function`
 * chose: the first one, as in the browser and in a collector.
 */
export function rscNamedRule(
  rscCache: RSCStyleCache,
  key: string,
  css: string,
): CachedStyle {
  const first = rscAtRuleStyle(rscCache, key, () => css);
  if (first.css !== css) warnNameConflict(css, 'first');
  return first;
}

/** The at-rules that styles define, `@keyframes` aside. */
export function rscAtRules(
  rscCache: RSCStyleCache,
  styles: Styles,
): CachedStyle[] {
  const atRules: CachedStyle[] = [];
  formatAtRules(styles, resolveProperty, (kind, name, css) => {
    const key = `__${kind}:${name}`;
    atRules.push(
      kind === 'property'
        ? rscProperty(rscCache, name, css)
        : kind === 'font-face'
          ? rscAtRuleStyle(rscCache, key, () => css)
          : rscNamedRule(rscCache, key, css),
    );
  });
  return atRules;
}

/**
 * The `@property` rule that defines a CSS name: the first one of a request. The
 * ones of the configuration are in the CSS of the collector and win over it.
 */
export function rscProperty(
  rscCache: RSCStyleCache,
  name: string,
  css: string,
): CachedStyle {
  const configured = getConfiguredStyles().properties.get(name);
  if (configured && configured !== css) warnNameConflict(css, 'configured');

  return rscAtRuleStyle(
    rscCache,
    `__property:${name}`,
    () => configured ?? css,
  );
}

/** Returns what the style functions queued, and clears the queue. */
export function flushQueue(rscCache: RSCStyleCache): InlineStyle[] {
  if (rscCache.queue.length === 0) return [];
  const queue = rscCache.queue;
  rscCache.queue = [];
  // The slots are gone with the buffer; a later replace has to append instead.
  rscCache.keyToIndex.clear();
  return queue;
}

/**
 * The CSS of `styles` for a caller that puts it into one `<style>` tag. A
 * request gets each style once this way: such a tag stays where it is, so a
 * second one would only repeat it.
 */
export function takeInlineCSS(
  styles: readonly InlineStyle[],
  scope?: RequestScope,
): string | undefined {
  const { taken } = getInlineCache(scope);
  const parts: string[] = [];
  const raw: string[] = [];

  for (const style of styles) {
    if (style.href) {
      if (taken.has(style)) continue;
      taken.add(style);
    }
    (style.isRaw ? raw : parts).push(style.css);
  }

  return toTagText(joinCSS([...parts, ...raw])) || undefined;
}

/**
 * Queue an at-rule of a style function whose key stands for its content. Like
 * the class of an element, every call queues it: the earlier ones can be in a
 * Suspense fallback, which React removes.
 */
export function queueAtRule(
  rscCache: RSCStyleCache,
  key: string,
  getCSS: () => string,
  isNameHashed?: boolean,
): void {
  rscCache.queue.push(rscAtRuleStyle(rscCache, key, getCSS, isNameHashed));
}

/**
 * Queue the other CSS of a style function, with dedup via emittedKeys.
 * Returns true if the CSS was added, false if it was already emitted.
 *
 * Pass `replace` for slot-keyed entries (an explicit `id`), where the last write
 * must win to match the client's update-tracking behavior. If the slot has
 * already been flushed into a `<style>` tag the new CSS is appended instead,
 * which still wins by cascade order.
 */
export function pushRSCCSS(
  rscCache: RSCStyleCache,
  key: string,
  css: string,
  replace?: boolean,
): boolean {
  const style = { css, isRaw: key.startsWith('raw:') || undefined };
  if (replace) {
    const pendingIndex = rscCache.keyToIndex.get(key);

    if (pendingIndex !== undefined) {
      rscCache.queue[pendingIndex] = style;
      return true;
    }
  } else if (rscCache.emittedKeys.has(key)) {
    return false;
  }

  rscCache.emittedKeys.add(key);
  rscCache.keyToIndex.set(key, rscCache.queue.length);
  rscCache.queue.push(style);
  return true;
}

/**
 * Queue an at-rule that has to go with the page, like the global rules. The
 * request gets it once.
 */
export function pushRSCAtRule(
  rscCache: RSCStyleCache,
  { href, css }: CachedStyle,
): void {
  pushRSCCSS(rscCache, href, css);
}

/**
 * Queue what `computeStylesWith()` returned, for a caller that renders no
 * `<style>` of its own (`useStyles()`). The next `tasty()` element emits it.
 */
export function queueInlineStyles(
  styles: readonly InlineStyle[],
  scope?: RequestScope,
): void {
  checkRequestScope(scope);
  getInlineCache(scope).queue.push(...styles);
}

export type StyleTarget =
  | { mode: 'ssr'; collector: ServerStyleCollector }
  | { mode: 'rsc'; cache: RSCStyleCache }
  | { mode: 'client' };

/**
 * Determine the current style injection target.
 * Centralizes the three-way detection (SSR collector / RSC cache / client DOM)
 * used by all style functions.
 */
export function getStyleTarget(scope?: RequestScope): StyleTarget {
  const collector = getCollector(scope);
  if (collector) return { mode: 'ssr', collector };
  if (typeof document === 'undefined') {
    checkRequestScope(scope);
    return { mode: 'rsc', cache: getInlineCache(scope) };
  }
  return { mode: 'client' };
}

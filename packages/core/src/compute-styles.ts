/**
 * Hook-free, synchronous style computation.
 *
 * Extracts the core logic from useStyles() into a plain function that can
 * be called during React render without any hooks. Three code paths:
 *
 * 1. SSR collector — styles collected via ServerStyleCollector
 * 2. Client inject — styles injected synchronously into the DOM
 * 3. RSC inline — styles returned, for the caller to put into `<style>` tags
 *
 * This enables tasty() components to work as React Server Components.
 */

import {
  categorizeStyleKeys,
  generateChunkCacheKey,
  renderStylesForChunk,
} from './chunks';
import { getGlobalInjector, getGlobalKeyframes } from './config';
import { inject, holdKeyframes, ownKeyframes, touch } from './injector';
import { injectAtRules } from './injector/at-rules';
import type { KeyframesSteps } from './injector/types';
import {
  applyKeyframeNames,
  getUsedKeyframes,
  resolveKeyframesNames,
} from './keyframes';
import type { StyleResult } from './pipeline';
import {
  flushQueue,
  getCollector,
  getInlineCache,
  rscAtRules,
  rscClassStyle,
  rscHashedKeyframes,
  rscPropertyTypes,
  takeInlineCSS,
} from './rsc-cache';
import type { InlineStyle, RequestScope, RSCStyleCache } from './rsc-cache';
import { collectAtRules, collectUsedKeyframes } from './ssr/collect-at-rules';
import type { ServerStyleCollector } from './ssr/collector';
import { getAnimatedRules } from './ssr/format-keyframes';
import type { Styles } from './styles/types';
import { hasKeys } from './utils/has-keys';
import { resolveRecipes } from './utils/resolve-recipes';

export interface ComputeStylesResult {
  className: string;
  /** CSS text to emit as an inline <style> tag (RSC mode only). */
  css?: string;
}

/** What `computeStylesWith()` returns: a list of styles in place of the CSS. */
export interface InlineStylesResult {
  className: string;
  /** What to render in `<style>` tags. Only where nothing else writes the CSS. */
  inlineStyles?: readonly InlineStyle[];
}

export interface ComputeStylesOptions {
  /** Target root for style injection (client only). Defaults to `document`. */
  root?: Document | ShadowRoot;
}

/** What a framework can say about the styles, on top of the public options. */
interface FrameworkOptions extends ComputeStylesOptions {
  /**
   * Set when `styles` outlives this call and will be passed in again — a
   * `tasty()` factory's own styles object rather than a per-render merge.
   * It lets chunk cache keys be memoized on the object, which is worth the
   * bookkeeping only when there is a next render to spend it on.
   */
  stableStyles?: boolean;
}

interface ProcessedChunk {
  className: string;
  rules: StyleResult[];
  /** Local animations this chunk runs, by their authored names. */
  animations?: string[];
}

const EMPTY_RESULT: InlineStylesResult = { className: '' };

// ---------------------------------------------------------------------------
// RSC (React Server Components) inline style support
// ---------------------------------------------------------------------------

/**
 * Process all chunks in RSC mode: render CSS to strings, allocate classNames,
 * and return both. The styles are all that this element needs, not only the
 * ones that are new in the request: an earlier element can be a Suspense
 * fallback, which React removes or never renders.
 */
function computeStylesRSC(
  rscCache: RSCStyleCache,
  styles: Styles,
  chunkMap: Map<string, string[]>,
  stableStyles: boolean,
): InlineStylesResult {
  const classNames: string[] = [];
  const elementRules: StyleResult[][] = [];
  const rscUsedKf = getUsedKeyframes(styles, getGlobalKeyframes());
  const rscKeyframeNames = rscUsedKf
    ? resolveKeyframesNames(rscUsedKf, styles)
    : null;

  // What the standalone style functions queued
  const inlineStyles = flushQueue(rscCache);

  // Before the chunks, whose values can show the type of a property: the first
  // definition wins. The keyframes come next, as in the browser.
  const atRules = rscAtRules(rscCache, styles);
  const keyframes = getNamedKeyframes(rscUsedKf, rscKeyframeNames).map(
    ([name, steps]) => rscHashedKeyframes(rscCache, name, steps),
  );

  for (const [chunkName, chunkStyleKeys] of chunkMap) {
    if (chunkStyleKeys.length === 0) continue;

    const baseKey = generateChunkCacheKey(
      styles,
      chunkName,
      chunkStyleKeys,
      stableStyles,
    );

    // Rendered before the class is allocated, for the same reason as the other
    // two paths: the key has to carry which keyframes these rules animate.
    const renderResult = renderStylesForChunk(
      styles,
      chunkName,
      chunkStyleKeys,
      baseKey,
    );
    if (renderResult.rules.length === 0) continue;

    const { rules, cacheKey } = applyKeyframeNames(
      renderResult.rules,
      rscKeyframeNames,
      baseKey,
    );

    const style = rscClassStyle(rscCache, cacheKey, rules);
    classNames.push(style.href);
    elementRules.push(rules);
    if (style.css) inlineStyles.push(style);
  }

  inlineStyles.push(...keyframes, ...atRules);
  for (const rules of getAnimatedRules(
    Object.values(rscUsedKf ?? {}),
    elementRules,
  )) {
    inlineStyles.push(...(rscPropertyTypes(rscCache, rules) ?? []));
  }

  // The style functions can queue one style many times.
  const unique = new Set<InlineStyle>();
  for (const style of inlineStyles) {
    if (style.types) for (const type of style.types) unique.add(type);
    unique.add(style);
  }

  return { className: classNames.join(' '), inlineStyles: [...unique] };
}

/** Used keyframes by the names of their rules, which stand for their steps. */
function getNamedKeyframes(
  usedKf: Record<string, KeyframesSteps> | null,
  names: Map<string, string> | null,
): [name: string, steps: KeyframesSteps][] {
  if (!usedKf || !names) return [];

  return Object.entries(usedKf).map(([authored, steps]) => [
    names.get(authored)!,
    steps,
  ]);
}

/**
 * Process a chunk on the SSR path: allocate via collector, render, collect CSS.
 */
function processChunkSSR(
  collector: ServerStyleCollector,
  styles: Styles,
  chunkName: string,
  styleKeys: string[],
  stableStyles: boolean,
  keyframeNames?: Map<string, string> | null,
): ProcessedChunk | null {
  if (styleKeys.length === 0) return null;

  const baseKey = generateChunkCacheKey(
    styles,
    chunkName,
    styleKeys,
    stableStyles,
  );

  // Rendered before the class is allocated: the key has to carry which
  // keyframes these rules animate, or two components authoring the same
  // shorthand over different definitions would share a class here and
  // disagree with the client, which does carry it.
  const renderResult = renderStylesForChunk(
    styles,
    chunkName,
    styleKeys,
    baseKey,
  );
  if (renderResult.rules.length === 0) return null;

  const { rules, cacheKey } = applyKeyframeNames(
    renderResult.rules,
    keyframeNames,
    baseKey,
  );

  const { className, isNewAllocation } = collector.allocateClassName(cacheKey);

  if (isNewAllocation) {
    collector.collectChunk(cacheKey, className, rules);
    collector.collectPropertyTypes(rules);
  }

  return { className, rules };
}

/**
 * Process a chunk on the client: render, allocate className, and inject
 * CSS synchronously. The injector's cache makes this idempotent.
 */
function processChunkSync(
  styles: Styles,
  chunkName: string,
  styleKeys: string[],
  stableStyles: boolean,
  root?: Document | ShadowRoot,
  keyframeNames?: Map<string, string> | null,
): ProcessedChunk | null {
  if (styleKeys.length === 0) return null;

  const cacheKey = generateChunkCacheKey(
    styles,
    chunkName,
    styleKeys,
    stableStyles,
  );
  const renderResult = renderStylesForChunk(
    styles,
    chunkName,
    styleKeys,
    cacheKey,
  );
  if (renderResult.rules.length === 0) return null;

  const {
    animations,
    rules,
    cacheKey: injectKey,
  } = applyKeyframeNames(renderResult.rules, keyframeNames, cacheKey);

  // `pin: false` — the render path keeps no dispose handle; the DOM is the
  // record of use, and `gc()` reclaims the class once no element carries it.
  const { className } = inject(rules, {
    cacheKey: injectKey,
    root,
    pin: false,
  });

  return {
    className,
    rules,
    animations,
  };
}

/**
 * Synchronous, hook-free style computation.
 *
 * Resolves recipes, categorizes style keys into chunks, renders CSS rules,
 * allocates class names, and injects / collects / returns the CSS.
 *
 * Three code paths:
 * 1. SSR collector — bound by `runWithCollector()`; CSS collected
 * 2. RSC inline — no collector and no `document`; CSS returned as `result.css`
 *    for the caller to emit as an inline `<style>` tag
 * 3. Client inject — CSS injected synchronously into the DOM (idempotent)
 *
 * @param styles - Tasty styles object (or undefined for no styles)
 * @param options - The root to write to
 */
export function computeStyles(
  styles: Styles | undefined,
  options?: ComputeStylesOptions,
): ComputeStylesResult {
  const result = computeStylesWith(styles, options);
  if (!result.inlineStyles) return result;

  return {
    className: result.className,
    css: takeInlineCSS(result.inlineStyles),
  };
}

/**
 * `computeStyles()` for a framework, which knows the request that renders now:
 * its collector, or the cache for what earlier calls returned inline.
 */
export function computeStylesWith(
  styles: Styles | undefined,
  options?: FrameworkOptions,
  scope?: RequestScope,
): InlineStylesResult {
  const collector = getCollector(scope);
  const isInline = !collector && typeof document === 'undefined';

  // Inline, an element without styles still renders what the style functions
  // queued. It may also have styles in another render, and has to be built the
  // same way then.
  if (!isInline && (!styles || !hasKeys(styles as Record<string, unknown>))) {
    return EMPTY_RESULT;
  }

  const resolved = resolveRecipes(styles ?? {});

  // Only the caller's own object can be declared reusable. When recipe
  // resolution rewrites it, `resolved` is a fresh per-render object and
  // memoizing on it would be pure overhead.
  const stableStyles = options?.stableStyles === true && resolved === styles;

  const chunkMap = categorizeStyleKeys(resolved as Record<string, unknown>);

  const chunks: ProcessedChunk[] = [];

  // Every path starts with the at-rules. The first definition of a property
  // wins, and a value in the configured styles, the keyframes or the rules can
  // show a type. With the `@function` polyfill, the values need the functions.
  if (collector) {
    collectAtRules(collector, resolved);
    collector.collectInternals();

    const ssrKf = getUsedKeyframes(resolved, getGlobalKeyframes());
    const ssrKeyframeNames = ssrKf
      ? resolveKeyframesNames(ssrKf, resolved)
      : null;
    collectUsedKeyframes(collector, getNamedKeyframes(ssrKf, ssrKeyframeNames));

    for (const [chunkName, chunkStyleKeys] of chunkMap) {
      const chunk = processChunkSSR(
        collector,
        resolved,
        chunkName,
        chunkStyleKeys,
        stableStyles,
        ssrKeyframeNames,
      );
      if (chunk) chunks.push(chunk);
    }

    for (const rules of getAnimatedRules(
      Object.values(ssrKf ?? {}),
      chunks.map((chunk) => chunk.rules),
    )) {
      collector.collectPropertyTypes(rules);
    }
  } else if (isInline) {
    // RSC path: return the styles, for the caller to put into <style> tags
    return computeStylesRSC(
      getInlineCache(scope),
      resolved,
      chunkMap,
      stableStyles,
    );
  } else {
    const root = options?.root;

    injectAtRules(getGlobalInjector(), resolved, options);

    const usedKf = getUsedKeyframes(resolved, getGlobalKeyframes());

    // Names first, and resolved the same way on every path: the rules that
    // animate them carry the name, and a rule written before it is known
    // cannot be corrected afterwards.
    const keyframeNames = usedKf
      ? resolveKeyframesNames(usedKf, resolved)
      : null;
    const keyframeKeys =
      usedKf && keyframeNames
        ? holdKeyframes(usedKf, keyframeNames, { root })
        : null;

    for (const [chunkName, chunkStyleKeys] of chunkMap) {
      const chunk = processChunkSync(
        resolved,
        chunkName,
        chunkStyleKeys,
        stableStyles,
        root,
        keyframeNames,
      );
      if (chunk) chunks.push(chunk);
    }

    // Only the classes whose rules actually name the animation own it — one
    // that merely rendered alongside would keep it alive for its own lifetime.
    // The reference is taken once however many times this renders, and released
    // when the last owner is collected.
    if (keyframeKeys) {
      for (const chunk of chunks) {
        for (const authored of chunk.animations ?? []) {
          const key = keyframeKeys.get(authored);
          if (key) ownKeyframes(key, chunk.className, { root });
        }
      }
    }
    for (const rules of getAnimatedRules(
      Object.values(usedKf ?? {}),
      chunks.map((chunk) => chunk.rules),
    )) {
      getGlobalInjector().inferProperties(rules, { root });
    }

    if (chunks.length > 0) touch({ root });
  }

  if (chunks.length === 0) return EMPTY_RESULT;
  if (chunks.length === 1) return { className: chunks[0].className };

  return { className: chunks.map((c) => c.className).join(' ') };
}

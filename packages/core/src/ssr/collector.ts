/**
 * ServerStyleCollector — server-safe style collector for SSR.
 *
 * Accumulates CSS rules and cache metadata during server rendering.
 * This is the server-side counterpart to StyleInjector: it allocates
 * hash-based class names using the configured `namePrefix` (defaults
 * to `'t'`), formats CSS rules into text, and tracks rendered class
 * names for lightweight client transfer.
 *
 * One instance is created per HTTP request. Concurrent requests
 * each get their own collector (via AsyncLocalStorage or React context).
 */

import {
  getRuntimeConfigState,
  hasAutoPropertyTypes,
  inferProperties,
} from '../config-resources';
import type { StyleResult } from '../pipeline';
import { PropertyTypeResolver } from '../properties/property-type-resolver';
import { hashString } from '../utils/hash';
import {
  DEFAULT_NAME_PREFIX,
  makeClassName,
  validateNamePrefix,
} from '../utils/name-prefix';
import {
  checkInDevBuild,
  warnNameConflict,
  warnOnceDev,
} from '../utils/warnings';
import { createServerStyleArtifact } from './artifacts';
import type { ServerStyleArtifact, ServerStyleArtifactKind } from './artifacts';
import {
  collectAtRule,
  collectUsedKeyframes,
  getConfiguredStyles,
} from './collect-at-rules';
import { formatGlobalRules } from './format-global-rules';
import { formatPropertyRule } from './format-property';
import { formatRules } from './format-rules';

export type { ServerStyleArtifact, ServerStyleArtifactKind } from './artifacts';

export class ServerStyleCollector {
  private chunks = new Map<string, string>();
  private cacheKeyToClassName = new Map<string, string>();
  private flushedKeys = new Set<string>();
  private propertyRules = new Map<string, string>();
  private flushedPropertyKeys = new Set<string>();
  private propertyTypeResolver = new PropertyTypeResolver();
  private keyframeRules = new Map<string, string>();
  private flushedKeyframeKeys = new Set<string>();
  private globalStyles = new Map<string, string>();
  /** The selectors of global styles without an `id`, in a development build. */
  private globalSelectors = new Set<string>();
  private flushedGlobalKeys = new Set<string>();
  private rawCSS = new Map<string, string>();
  private flushedRawKeys = new Set<string>();
  private fontFaceRules = new Map<string, string>();
  private flushedFontFaceKeys = new Set<string>();
  private counterStyleRules = new Map<string, string>();
  private flushedCounterStyleKeys = new Set<string>();
  private functionRules = new Map<string, string>();
  private flushedFunctionKeys = new Set<string>();
  /** The rules that another one with the same name can replace. */
  private weakRules = new Set<string>();
  private internals: 'none' | 'deferred' | 'collected' = 'none';
  private namePrefix: string;

  /**
   * @param namePrefix - Optional override for the configured prefix, for the
   *   class names of this collector.
   *   Defaults to the value from `configure({ namePrefix })` (or `'t'`).
   *   Pass an explicit prefix when constructing a collector outside the
   *   normal configure() lifecycle (e.g. in tests). Validated eagerly
   *   so misconfiguration fails before any CSS is collected.
   */
  constructor(namePrefix?: string) {
    if (namePrefix !== undefined) {
      validateNamePrefix(namePrefix);
    }
    this.namePrefix =
      namePrefix ?? getRuntimeConfigState()?.namePrefix ?? DEFAULT_NAME_PREFIX;
  }

  private generateClassName(cacheKey: string): string {
    return makeClassName(this.namePrefix, hashString(cacheKey));
  }

  /**
   * Collect internal @property rules and :root token defaults.
   * Mirrors markStylesGenerated() from the client-side injector.
   * Called automatically on first chunk collection; idempotent.
   *
   * Internals are always emitted here — the RSC path deliberately
   * defers to SSR so that tokens appear exactly once per page in
   * <style data-tastyle-ssr> (avoiding duplication of large token sets).
   *
   * @param options - Pass `defer` for a rule that is no style. In the browser
   *   it comes before the internals, so they wait for the first style, or for
   *   the moment when the CSS is read.
   */
  collectInternals(options?: { defer?: boolean }): void {
    if (this.internals === 'collected') return;
    this.internals = options?.defer ? 'deferred' : 'collected';
    if (options?.defer) return;

    const { atRules, styles } = getConfiguredStyles();
    for (const rule of atRules) collectAtRule(this, rule, { weak: true });

    for (const { key, rules, keyframes } of styles) {
      collectUsedKeyframes(this, keyframes);
      const css = formatGlobalRules(rules);
      if (css) this.collectGlobalStyles(key, css);
      // Not the ones of `getConfiguredStyles()`: an earlier rule can have
      // defined a property that others depend on.
      this.collectPropertyTypes(rules);
    }
  }

  /**
   * Allocate a className for a cache key, server-side.
   * Mirrors StyleInjector.allocateClassName but without DOM access.
   */
  allocateClassName(cacheKey: string): {
    className: string;
    isNewAllocation: boolean;
  } {
    const existing = this.cacheKeyToClassName.get(cacheKey);
    if (existing) {
      return { className: existing, isNewAllocation: false };
    }

    const className = this.generateClassName(cacheKey);
    this.cacheKeyToClassName.set(cacheKey, className);

    return { className, isNewAllocation: true };
  }

  /**
   * Record CSS rules for a chunk.
   * Called by useStyles during server render.
   */
  collectChunk(
    cacheKey: string,
    className: string,
    rules: StyleResult[],
  ): void {
    if (this.chunks.has(cacheKey)) return;
    const css = formatRules(rules, className);
    if (css) {
      this.chunks.set(cacheKey, css);
    }
  }

  /**
   * Record a @property rule, by its CSS name (`--name`). The first one with a
   * name stays, as in the browser. Pass `weak: true` for an inferred type,
   * which gives way to another rule.
   */
  collectProperty(
    name: string,
    css: string,
    options?: { weak?: boolean },
  ): void {
    const existing = this.propertyRules.get(name);

    if (existing !== undefined) {
      if (options?.weak || !this.weakRules.delete(existing)) return;
      // Streaming can have sent the weak one. The later rule wins on the page.
      if (existing !== css) this.flushedPropertyKeys.delete(name);
    } else if (options?.weak) {
      this.weakRules.add(css);
    }

    this.propertyRules.set(name, css);
  }

  /**
   * Record a @property rule for each custom property whose type a value in
   * `rules` shows, as the browser does when it writes them. Nothing with
   * `configure({ autoPropertyTypes: false })`.
   */
  collectPropertyTypes(rules: readonly { declarations?: string }[]): void {
    if (!hasAutoPropertyTypes()) return;

    inferProperties(
      rules,
      this.propertyTypeResolver,
      (name) => this.propertyRules.has(name),
      (name, definition, weak) =>
        this.collectProperty(name, formatPropertyRule(name, definition), {
          weak,
        }),
    );
  }

  /**
   * Record a @keyframes rule. Another one with the same name replaces it, as
   * in the browser, where a component can change its steps.
   */
  collectKeyframes(name: string, css: string): void {
    const existing = this.keyframeRules.get(name);
    if (existing === css) return;
    if (existing !== undefined) warnNameConflict(css, 'last');

    this.keyframeRules.set(name, css);
    // Streaming can have sent the other one. The later rule wins on the page.
    this.flushedKeyframeKeys.delete(name);
  }

  /**
   * Record a @font-face rule. Deduplicated by key (content hash).
   */
  collectFontFace(key: string, css: string): void {
    if (!this.fontFaceRules.has(key)) {
      this.fontFaceRules.set(key, css);
    }
  }

  /**
   * Record a @counter-style rule. The first one with a name stays, as in the
   * browser. Pass `weak: true` for global `configure()` definitions, which
   * give way to another rule.
   */
  collectCounterStyle(
    name: string,
    css: string,
    options?: { weak?: boolean },
  ): void {
    this.collectNamedRule(
      this.counterStyleRules,
      this.flushedCounterStyleKeys,
      name,
      css,
      options?.weak,
    );
  }

  /**
   * Record a @function rule, by its CSS function name. The first one with a
   * name stays, and `weak` works, as in `collectCounterStyle()`.
   */
  collectFunction(
    name: string,
    css: string,
    options?: { weak?: boolean },
  ): void {
    this.collectNamedRule(
      this.functionRules,
      this.flushedFunctionKeys,
      name,
      css,
      options?.weak,
    );
  }

  private collectNamedRule(
    rules: Map<string, string>,
    flushedKeys: Set<string>,
    name: string,
    css: string,
    weak = false,
  ): void {
    const existing = rules.get(name);

    if (existing === undefined) {
      rules.set(name, css);
      if (weak) this.weakRules.add(css);
      return;
    }
    if (weak) return;

    const isExistingWeak = this.weakRules.delete(existing);
    if (existing === css) return;

    if (!isExistingWeak) {
      warnNameConflict(css, 'first');
      return;
    }

    rules.set(name, css);
    // Streaming can have sent the weak one. The later rule wins on the page.
    flushedKeys.delete(name);
  }

  /**
   * Record global styles (from useGlobalStyles). Deduplicated by key.
   *
   * Pass `replace` for slot-keyed entries (an explicit `id`), where the last
   * write must win to match the client's update-tracking behavior.
   */
  collectGlobalStyles(key: string, css: string, replace?: boolean): void {
    if (replace || !this.globalStyles.has(key)) {
      if (!replace) checkInDevBuild(() => this.warnAboutSharedSelector(key));
      this.globalStyles.set(key, css);
    }
  }

  /**
   * Without an `id`, the browser has one place for each selector, and the last
   * call replaces the others. It can't tell two calls from an update.
   *
   * @param key - `global:<selector>:<hash of the CSS>`
   */
  private warnAboutSharedSelector(key: string): void {
    const selector = /^global:(.*):[^:]*$/s.exec(key)?.[1];
    if (selector === undefined) return;

    if (this.globalSelectors.has(selector)) {
      warnOnceDev(
        `shared-selector:${selector}`,
        `Two calls of useGlobalStyles("${selector}") have different styles. ` +
          'The server keeps both, but the browser keeps only the last one. ' +
          'Give each call its own `id`.',
      );
    }
    this.globalSelectors.add(selector);
  }

  /**
   * Record raw CSS text (from useRawCSS). Deduplicated by key.
   *
   * Pass `replace` for slot-keyed entries (an explicit `id`), where the last
   * write must win to match the client's update-tracking behavior.
   */
  collectRawCSS(key: string, css: string, replace?: boolean): void {
    if (replace || !this.rawCSS.has(key)) {
      this.rawCSS.set(key, css);
    }
  }

  /**
   * Return the collected CSS as structured, ordered artifacts.
   *
   * Artifact boundaries are part of the collector output so build tools never
   * need to split or parse CSS text. IDs include the logical collection key
   * and content, making them stable across equivalent page renders while a CSS
   * change always produces a different ID.
   */
  getArtifacts(): ServerStyleArtifact[] {
    if (this.internals === 'deferred') this.collectInternals();

    const artifacts: ServerStyleArtifact[] = [];

    const append = (
      kind: ServerStyleArtifactKind,
      entries: Iterable<[string, string]>,
    ) => {
      for (const [key, css] of entries) {
        artifacts.push(
          createServerStyleArtifact(kind, key, css, artifacts.length),
        );
      }
    };

    append('property', this.propertyRules);
    append('font-face', this.fontFaceRules);
    append('counter-style', this.counterStyleRules);
    append('function', this.functionRules);
    append('raw', this.rawCSS);
    append('global', this.globalStyles);
    append('chunk', this.chunks);
    append('keyframes', this.keyframeRules);

    return artifacts;
  }

  /**
   * Extract all CSS collected so far as a single string.
   * Includes @property and @keyframes rules.
   * Used for non-streaming SSR (renderToString).
   */
  getCSS(): string {
    return this.getArtifacts()
      .map(({ css }) => css)
      .join('\n');
  }

  /**
   * Flush only newly collected CSS since the last flush.
   * Used for streaming SSR (renderToPipeableStream + useServerInsertedHTML).
   */
  flushCSS(): string {
    if (this.internals === 'deferred') this.collectInternals();

    const parts: string[] = [];

    for (const [name, css] of this.propertyRules) {
      if (!this.flushedPropertyKeys.has(name)) {
        parts.push(css);
        this.flushedPropertyKeys.add(name);
      }
    }

    for (const [key, css] of this.fontFaceRules) {
      if (!this.flushedFontFaceKeys.has(key)) {
        parts.push(css);
        this.flushedFontFaceKeys.add(key);
      }
    }

    for (const [key, css] of this.counterStyleRules) {
      if (!this.flushedCounterStyleKeys.has(key)) {
        parts.push(css);
        this.flushedCounterStyleKeys.add(key);
      }
    }

    for (const [key, css] of this.functionRules) {
      if (!this.flushedFunctionKeys.has(key)) {
        parts.push(css);
        this.flushedFunctionKeys.add(key);
      }
    }

    for (const [key, css] of this.rawCSS) {
      if (!this.flushedRawKeys.has(key)) {
        parts.push(css);
        this.flushedRawKeys.add(key);
      }
    }

    for (const [key, css] of this.globalStyles) {
      if (!this.flushedGlobalKeys.has(key)) {
        parts.push(css);
        this.flushedGlobalKeys.add(key);
      }
    }

    for (const [key, css] of this.chunks) {
      if (!this.flushedKeys.has(key)) {
        parts.push(css);
        this.flushedKeys.add(key);
      }
    }

    for (const [name, css] of this.keyframeRules) {
      if (!this.flushedKeyframeKeys.has(name)) {
        parts.push(css);
        this.flushedKeyframeKeys.add(name);
      }
    }

    return parts.join('\n');
  }

  private flushedClassNames = new Set<string>();

  /**
   * Return class names rendered since the last call (for streaming).
   * Used to emit lightweight class-list scripts for client hydration.
   */
  getRenderedClassNames(): string[] {
    const names: string[] = [];
    for (const className of this.cacheKeyToClassName.values()) {
      if (!this.flushedClassNames.has(className)) {
        this.flushedClassNames.add(className);
        names.push(className);
      }
    }
    return names;
  }
}

/**
 * Factory for creating a {@link ServerStyleCollector} instance.
 *
 * Canonical functional entry point; the `ServerStyleCollector` class remains
 * exported for advanced/internal use.
 *
 * @param namePrefix - Optional override for the configured class-name prefix.
 *   Defaults to the value from `configure({ namePrefix })` (or `'t'`).
 *
 * @example
 * ```ts
 * import { createServerStyleCollector } from '@tastyle/react/ssr';
 *
 * const collector = createServerStyleCollector();
 * ```
 */
export function createServerStyleCollector(
  namePrefix?: string,
): ServerStyleCollector {
  return new ServerStyleCollector(namePrefix);
}

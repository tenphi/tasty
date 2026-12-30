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
import { createPropertyGraph } from '../properties/infer-types';
import type { InferenceRule } from '../properties/infer-types';
import { hashAtRule, hashString } from '../utils/hash';
import {
  DEFAULT_NAME_PREFIX,
  makeClassName,
  validateNamePrefix,
} from '../utils/name-prefix';
import { RAW_END, splitImports } from '../utils/raw-css';
import {
  checkInDevBuild,
  warnNameConflict,
  warnOnceDev,
} from '../utils/warnings';
import { createServerStyleArtifact } from './artifacts';
import type { ServerStyleArtifact, ServerStyleArtifactKind } from './artifacts';
import { collectAtRule, getConfiguredStyles } from './collect-at-rules';
import { formatWeakRule } from './format-at-rules';
import { formatGlobalRules } from './format-global-rules';
import { formatKeyframesCSS } from './format-keyframes';
import {
  formatPropertyRule,
  formatPropertyTypes,
  hasPropertyType,
} from './format-property';
import { formatRules } from './format-rules';

export type { ServerStyleArtifact, ServerStyleArtifactKind } from './artifacts';

type Section = [
  kind: ServerStyleArtifactKind,
  rules: Map<string, string>,
  flushed: Set<string>,
];

export class ServerStyleCollector {
  private chunks = new Map<string, string>();
  private cacheKeyToClassName = new Map<string, string>();
  private flushedKeys = new Set<string>();
  private propertyRules = new Map<string, string>();
  private flushedPropertyKeys = new Set<string>();
  /** The types that values show, for properties without a definition. */
  private typeRules = new Map<string, string>();
  private flushedTypeKeys = new Set<string>();
  private propertyGraph = createPropertyGraph(
    () => getConfiguredStyles().graph,
  );
  private keyframeRules = new Map<string, string>();
  private flushedKeyframeKeys = new Set<string>();
  private globalStyles = new Map<string, string>();
  /** The selectors of global styles without an `id`, in a development build. */
  private globalSelectors = new Set<string>();
  private flushedGlobalKeys = new Set<string>();
  private rawCSS = new Map<string, string>();
  private flushedRawKeys = new Set<string>();
  /** Whether `flushCSS()` has returned CSS. */
  private isStreaming = false;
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

    const { atRules, styles, types } = getConfiguredStyles();
    for (const rule of atRules) collectAtRule(this, rule, { weak: true });

    for (const { key, rules, keyframes } of styles) {
      for (const [name, steps] of keyframes) {
        this.collectKeyframes(name, formatKeyframesCSS(name, steps));
      }
      const css = formatGlobalRules(rules);
      if (css) this.collectGlobalStyles(key, css);
    }

    for (const [name, css] of types) this.collectPropertyType(name, css);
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
   * Record the definition of a property, by its CSS name (`--name`). The first
   * one with a name stays, as in the browser.
   */
  collectProperty(name: string, css: string): void {
    if (!this.propertyRules.has(name)) this.propertyRules.set(name, css);
  }

  /** Record a @property rule for a type, unless the property has a rule. */
  private collectPropertyType(name: string, css: string): void {
    if (hasPropertyType(this.getType(name), css)) return;
    this.typeRules.set(name, css);
    // Streaming can have sent the type that this rule replaces.
    this.flushedTypeKeys.delete(name);
  }

  private getType(name: string): string | undefined {
    return this.propertyRules.has(name)
      ? 'definition'
      : this.typeRules.get(name);
  }

  /**
   * Record a @property rule for each custom property whose type a value in
   * `rules` shows, as the browser does when it writes them. Nothing with
   * `configure({ autoPropertyTypes: false })`.
   */
  collectPropertyTypes(rules: readonly InferenceRule[]): void {
    if (!hasAutoPropertyTypes()) return;

    inferProperties(
      rules,
      this.propertyGraph,
      (name) => this.getType(name),
      (name, definition, isInferred) => {
        const css = formatPropertyRule(name, definition);
        if (isInferred) this.collectPropertyType(name, css);
        else this.collectProperty(name, css);
      },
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
    if (replace) {
      this.replaceRule(this.globalStyles, this.flushedGlobalKeys, key, css);
    } else if (!this.globalStyles.has(key)) {
      checkInDevBuild(() => this.warnAboutSharedSelector(key));
      this.globalStyles.set(key, css);
    }
  }

  /** The new one takes the place of the old, or follows it if that was sent. */
  private replaceRule(
    rules: Map<string, string>,
    flushedKeys: Set<string>,
    key: string,
    css: string,
  ): void {
    if (rules.get(key) === css) return;
    rules.set(key, css);
    flushedKeys.delete(key);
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
    if (replace) {
      this.replaceRule(this.rawCSS, this.flushedRawKeys, key, css);
    } else if (!this.rawCSS.has(key)) {
      this.rawCSS.set(key, css);
    }
  }

  /**
   * Whether to send the end of the raw CSS. In a stream only the first part has
   * one: the others are in the body, after all rules of the browser.
   */
  private get hasRawEnd(): boolean {
    return this.isStreaming
      ? this.flushedRawKeys.has(RAW_END)
      : this.rawCSS.size > 0;
  }

  /** Everything collected, in the order of the final cascade. */
  private getSections(): Section[] {
    if (this.internals === 'deferred') this.collectInternals();

    const imports = new Map<string, string>();
    const raw = new Map<string, string>();
    for (const [key, css] of this.rawCSS) {
      const [start, rest] = splitImports(css);
      if (start) imports.set(start, start);
      if (rest.trim()) raw.set(key, rest);
    }
    if (this.hasRawEnd) raw.set(RAW_END, RAW_END);

    return [
      // A browser ignores an `@import` after another rule.
      ['raw', imports, this.flushedRawKeys],
      ['property', this.propertyRules, this.flushedPropertyKeys],
      ['property', this.typeRules, this.flushedTypeKeys],
      ['font-face', this.fontFaceRules, this.flushedFontFaceKeys],
      ['counter-style', this.counterStyleRules, this.flushedCounterStyleKeys],
      ['function', this.functionRules, this.flushedFunctionKeys],
      ['raw', raw, this.flushedRawKeys],
      ['global', this.globalStyles, this.flushedGlobalKeys],
      ['chunk', this.chunks, this.flushedKeys],
      ['keyframes', this.keyframeRules, this.flushedKeyframeKeys],
    ];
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
    const artifacts: ServerStyleArtifact[] = [];

    for (const [kind, rules] of this.getSections()) {
      for (const [key, rule] of rules) {
        const css =
          rules === this.typeRules
            ? formatPropertyTypes([rule])
            : this.formatRule(rule);
        artifacts.push(
          createServerStyleArtifact(kind, key, css, artifacts.length),
        );
      }
    }

    return artifacts;
  }

  /**
   * Extract all CSS collected so far as a single string.
   * Includes @property and @keyframes rules.
   * Used for non-streaming SSR (renderToString).
   */
  getCSS(): string {
    return this.joinRules(() => true);
  }

  /**
   * Flush only newly collected CSS since the last flush.
   * Used for streaming SSR (renderToPipeableStream + useServerInsertedHTML).
   */
  flushCSS(): string {
    const css = this.joinRules((key, flushed) => {
      if (flushed.has(key)) return false;
      flushed.add(key);
      return true;
    });
    this.isStreaming ||= css !== '';
    return css;
  }

  private formatRule(css: string): string {
    return this.weakRules.has(css) ? formatWeakRule(css) : css;
  }

  /** The CSS of the rules that `isIncluded` takes, with the types together. */
  private joinRules(
    isIncluded: (key: string, flushed: Set<string>) => boolean,
  ): string {
    const parts: string[] = [];

    for (const [, rules, flushed] of this.getSections()) {
      const included: string[] = [];
      for (const [key, css] of rules) {
        if (isIncluded(key, flushed)) included.push(this.formatRule(css));
      }

      if (included.length === 0) continue;
      if (rules === this.typeRules) parts.push(formatPropertyTypes(included));
      else parts.push(...included);
    }

    return parts.join('\n');
  }

  /** The class names and at-rules that `getRenderedClassNames()` returned. */
  private listed = new Set<string>();

  /**
   * Return what is new since the last call (for streaming): the class names,
   * and a key for each at-rule and for the CSS of each place of
   * `useGlobalStyles()` and `useRawCSS()`. With this list, the browser doesn't
   * write their CSS again. It finds the `@property` rules in the sheets.
   */
  getRenderedClassNames(): string[] {
    const names: string[] = [];
    const list = (item: string, isClass?: boolean) => {
      // Only a new rule is hashed: a font in a data URL is long.
      if (this.listed.has(item)) return;
      this.listed.add(item);
      names.push(isClass ? item : hashAtRule(item));
    };

    for (const name of this.cacheKeyToClassName.values()) list(name, true);
    for (const rules of [
      this.fontFaceRules,
      this.counterStyleRules,
      this.functionRules,
      this.keyframeRules,
    ]) {
      for (const css of rules.values()) list(css);
    }
    if (this.hasRawEnd) list(RAW_END);
    for (const places of [this.rawCSS, this.globalStyles]) {
      for (const [key, css] of places) {
        // The browser doesn't ask for the configured ones.
        if (!key.startsWith('__')) list(key + css);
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

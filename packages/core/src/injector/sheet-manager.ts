import { formatKeyframesSteps } from '../ssr/format-keyframes';
import { splitSelectorsSafely } from '../utils/selector-transform';
import {
  checkInDevBuild,
  checkInDevEnv,
  warnOnceInDevBuild,
} from '../utils/warnings';

import { HYDRATED_RULE_INDEX } from './types';
import type {
  CacheMetrics,
  InjectionMode,
  KeyframesInfo,
  KeyframesSteps,
  RawCSSInfo,
  RawCSSResult,
  RootRegistry,
  RuleInfo,
  SheetInfo,
  StyleInjectorConfig,
  StyleRule,
} from './types';

const supportsConstructableSheets =
  typeof CSSStyleSheet !== 'undefined' &&
  (() => {
    try {
      new CSSStyleSheet();
      return true;
    } catch {
      return false;
    }
  })();

/** The sheets that the server wrote, without the ones of Server Components. */
export function getServerSheets(root: Document | ShadowRoot): CSSStyleSheet[] {
  // In jsdom, a shadow root has no list of its sheets.
  return [...(root.styleSheets ?? [])].filter((sheet) =>
    (sheet.ownerNode as Element | null)?.hasAttribute?.('data-tastyle-ssr'),
  );
}

/**
 * Whether the server wrote this very rule, in a `<style>`. For at-rules: the
 * browser has no list of them, as it has of the classes.
 */
export function isServerRule(
  root: Document | ShadowRoot,
  { selector, declarations }: StyleRule,
): boolean {
  const css = `${selector} { ${declarations} }`;
  return getServerSheets(root).some((sheet) =>
    sheet.ownerNode?.textContent?.includes(css),
  );
}

function wrapAtRules(css: string, atRules?: string[]): string {
  return (
    atRules?.reduce((wrapped, atRule) => `${atRule} { ${wrapped} }`, css) ?? css
  );
}

function rulesToCSS(sheet: CSSStyleSheet): string {
  return Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');
}

function rawBlocksToCSS(blocks: Map<string, RawCSSInfo>): string {
  return [...blocks.values()]
    .sort((a, b) => a.startOffset - b.startOffset)
    .map((block) => block.css)
    .join('\n');
}

/**
 * Where the rules go that a browser reads only from the document: in a shadow
 * root, `@property` and `@font-face` have no effect.
 */
export function getDocument(root?: Document | ShadowRoot): Document {
  return root ? (root.ownerDocument ?? (root as Document)) : document;
}

/**
 * A sheet that `root` can adopt. It has to come from the window of the root,
 * which can be the one of an iframe.
 */
function createAdoptedSheet(root: ShadowRoot): CSSStyleSheet {
  return new root.ownerDocument.defaultView!.CSSStyleSheet();
}

function createMetrics(): CacheMetrics {
  return {
    hits: 0,
    misses: 0,
    bulkCleanups: 0,
    totalInsertions: 0,
    totalUnused: 0,
    stylesCleanedUp: 0,
    cleanupHistory: [],
    startTime: Date.now(),
  };
}

/**
 * Warns about a rule that the browser dropped, unless that is expected: the
 * selector is for another browser, or the engine has no `@property`.
 */
function warnAboutRejectedRule(
  registry: RootRegistry,
  styleSheet: CSSStyleSheet,
  selector: string,
  css: string,
  error: unknown,
): void {
  checkInDevEnv(() => {
    if (
      // Such as `::-moz-range-thumb`.
      /:-(?:moz|webkit|ms)-/.test(selector) ||
      (selector.startsWith('@property ') &&
        !engineSupportsAtProperty(registry, styleSheet))
    ) {
      return;
    }

    warnOnceInDevBuild(`rejected-rule:${css}`, 'Browser rejected CSS rule:', [
      css,
      error,
    ]);
  });
}

/**
 * Probe whether the underlying CSS engine supports `@property` at-rules, for
 * the warning above. Result is cached per registry on
 * `registry.atPropertySupported`.
 *
 * The probe inserts and immediately deletes a minimal known-valid rule
 * (`@property --__tasty_probe__ { syntax: "*"; inherits: true; }`).
 * Engines that lack `@property` support (jsdom, happy-dom) reject any
 * `@property` rule including this one, so a probe failure is a reliable
 * signal that further `@property` rejections are environmental noise and
 * not user-authored bugs.
 *
 * The probe is intentionally a separate operation from the user's failing
 * insertion: we don't want to leak `--__tasty_probe__` into the sheet, so
 * on success we delete the probe rule immediately, leaving `ruleCount`
 * and `cssRules.length` unchanged.
 */
function engineSupportsAtProperty(
  registry: RootRegistry,
  styleSheet: CSSStyleSheet,
): boolean | undefined {
  return checkInDevBuild(() => {
    if (registry.atPropertySupported !== undefined) {
      return registry.atPropertySupported;
    }

    const probeRule =
      '@property --__tasty_probe__ { syntax: "*"; inherits: true; }';

    try {
      const probeIdx = styleSheet.cssRules.length;
      styleSheet.insertRule(probeRule, probeIdx);
      try {
        styleSheet.deleteRule(probeIdx);
      } catch {
        // noop: unable to delete the probe; leaving it in is harmless
        // (declares an unused CSS custom property scoped to documentElement)
      }
      registry.atPropertySupported = true;
    } catch {
      registry.atPropertySupported = false;
    }

    return registry.atPropertySupported;
  });
}

export class SheetManager {
  private rootRegistries = new WeakMap<Document | ShadowRoot, RootRegistry>();
  /**
   * The roots with a registry, so that background GC can iterate them all. The
   * references are weak: a shadow root goes away with its host, and one whose
   * host is out of the page for a while keeps its styles.
   */
  private activeRoots = new Set<WeakRef<Document | ShadowRoot>>();
  private config: StyleInjectorConfig;
  /** Dedicated style elements for raw CSS per root */
  private rawStyleElements = new WeakMap<
    Document | ShadowRoot,
    HTMLStyleElement
  >();
  /** Constructable sheets for raw CSS in adopted mode */
  private rawConstructableSheets = new WeakMap<ShadowRoot, CSSStyleSheet>();
  /** Tracking for raw CSS blocks per root */
  private rawCSSBlocks = new WeakMap<
    Document | ShadowRoot,
    Map<string, RawCSSInfo>
  >();
  /** Counter for generating unique raw CSS IDs */
  private rawCSSCounter = 0;

  constructor(config: StyleInjectorConfig) {
    this.config = config;
  }

  /**
   * Resolve the underlying CSSStyleSheet from a SheetInfo,
   * abstracting away adopted vs style-element modes.
   */
  getCSSSheet(sheetInfo: SheetInfo): CSSStyleSheet | null {
    if (sheetInfo.constructableSheet) return sheetInfo.constructableSheet;
    return sheetInfo.sheet?.sheet ?? null;
  }

  /**
   * Remove rule indices from a text-mode sheet and rewrite the element's text.
   * Returns the indices that were actually removed.
   */
  private deleteTextRules(sheet: SheetInfo, indices: number[]): number[] {
    const rules = sheet.textRules;
    if (!rules) return [];

    const removed = [...new Set(indices)]
      .filter((idx) => idx >= 0 && idx < rules.length)
      .sort((a, b) => b - a);

    for (const idx of removed) {
      rules.splice(idx, 1);
    }

    if (removed.length > 0 && sheet.sheet) {
      sheet.sheet.textContent = rules.length ? '\n' + rules.join('\n') : '';
    }

    return removed;
  }

  /**
   * Delete the rules at `indices` from a CSSOM sheet. Returns the indices that
   * were actually removed.
   */
  private deleteSheetRules(sheet: SheetInfo, indices: number[]): number[] {
    const styleSheet = this.getCSSSheet(sheet);
    if (!styleSheet) return [];

    const removed: number[] = [];

    // From the last one, so that the other indices still fit.
    for (const index of [...indices].sort((a, b) => b - a)) {
      if (index < 0 || index >= styleSheet.cssRules.length) continue;

      try {
        styleSheet.deleteRule(index);
        removed.push(index);
      } catch (error) {
        console.warn(`[Tasty] Failed to delete rule at index ${index}:`, error);
      }
    }

    return removed;
  }

  /**
   * Determine the injection mode for a root.
   * ShadowRoot uses adopted stylesheets when supported; Document uses <style> elements.
   */
  private detectInjectionMode(root: Document | ShadowRoot): InjectionMode {
    const doc = getDocument(root);

    if (
      root !== doc &&
      // A document without a window has no sheets to adopt.
      doc.defaultView &&
      supportsConstructableSheets &&
      !this.config.forceTextInjection
    ) {
      return 'adopted';
    }
    return 'style-element';
  }

  /**
   * Get or create registry for a root (Document or ShadowRoot)
   */
  getRegistry(root: Document | ShadowRoot): RootRegistry {
    let registry = this.rootRegistries.get(root);

    if (!registry) {
      registry = {
        root: new WeakRef(root),
        sheets: [],
        pinCounts: new Map(),
        rules: new Map(),
        cacheKeyToClassName: new Map(),
        metrics: this.config.devMode ? createMetrics() : undefined,
        keyframesCache: new Map(),
        keyframesNameToContent: new Map(),
        injectedProperties: new Map(),
        injectedFontFaces: new Set<string>(),
        namedRules: new Map(),
        globalRules: new Map(),
        unusedSince: new Map(),
        localKeyframes: new Map(),
        touchCount: 0,
        serverClassSyncIndex: 0,
        rscStylesScanned: false,
        injectionMode: this.detectInjectionMode(root),
      };

      this.rootRegistries.set(root, registry);
      this.activeRoots.add(registry.root);
    }

    return registry;
  }

  /** Return all roots with active registries (for background GC sweep). */
  *getActiveRoots(): Iterable<Document | ShadowRoot> {
    for (const ref of this.activeRoots) {
      const root = ref.deref();
      if (root) yield root;
      else this.activeRoots.delete(ref);
    }
  }

  /** Check whether any roots have active registries. */
  hasActiveRoots(): boolean {
    return this.activeRoots.size > 0;
  }

  /**
   * Create a new stylesheet for the registry.
   * In adopted mode (ShadowRoot), creates a constructable CSSStyleSheet and
   * pushes it to adoptedStyleSheets. Otherwise creates a <style> element.
   */
  createSheet(registry: RootRegistry, root: Document | ShadowRoot): SheetInfo {
    if (registry.injectionMode === 'adopted') {
      const constructableSheet = createAdoptedSheet(root as ShadowRoot);

      // Append after any existing raw CSS sheet
      (root as ShadowRoot).adoptedStyleSheets = [
        ...(root as ShadowRoot).adoptedStyleSheets,
        constructableSheet,
      ];

      const sheetInfo: SheetInfo = {
        sheet: null,
        constructableSheet,
        ruleCount: 0,
      };

      registry.sheets.push(sheetInfo);
      return sheetInfo;
    }

    const sheet = this.createStyleElement(root);

    // Pin the write mode now: `insertRule` and `deleteRule` must agree on it for
    // the lifetime of the sheet, otherwise tracked rule indices desync from
    // whichever representation is actually applied.
    const textMode =
      this.config.forceTextInjection === true || sheet.sheet == null;

    const sheetInfo: SheetInfo = {
      sheet,
      ruleCount: 0,
      textMode,
      ...(textMode ? { textRules: [] } : {}),
    };

    registry.sheets.push(sheetInfo);
    return sheetInfo;
  }

  /**
   * Create a style element and append to document
   */
  private createStyleElement(
    root: Document | ShadowRoot,
    attribute = 'data-tasty',
  ): HTMLStyleElement {
    const style =
      (root as Document).createElement?.('style') ||
      document.createElement('style');

    if (this.config.nonce) {
      style.nonce = this.config.nonce;
    }

    style.setAttribute(attribute, '');

    // Documents inject into their head; shadow roots accept the style directly.
    ('head' in root && root.head ? root.head : root).appendChild(style);

    // Verify it was actually added - log only if there's a problem and we're not using forceTextInjection
    if (
      attribute === 'data-tasty' &&
      !style.isConnected &&
      !this.config.forceTextInjection
    ) {
      console.error(
        '[Tasty] SheetManager: style element failed to connect to the DOM.',
        {
          parentNode: style.parentNode?.nodeName,
          isConnected: style.isConnected,
        },
      );
    }

    return style;
  }

  /** Insert a rule after the others of its sheet. Returns its index. */
  private appendRule(
    sheet: SheetInfo,
    styleSheet: CSSStyleSheet,
    css: string,
  ): number {
    return styleSheet.insertRule(
      css,
      Math.min(sheet.ruleCount, styleSheet.cssRules.length),
    );
  }

  /**
   * Append a rule to the text of a style element. Returns its index.
   *
   * `textContent` cannot be edited rule by rule, so a text-mode sheet keeps the
   * texts in `textRules`: a deletion rebuilds the element from them.
   */
  private appendTextRule(sheet: SheetInfo, css: string): number {
    const style = sheet.sheet!;
    style.textContent = (style.textContent || '') + '\n' + css;
    sheet.textRules?.push(css);

    return sheet.ruleCount;
  }

  /**
   * Insert CSS rules as a single block
   */
  insertRule(
    registry: RootRegistry,
    flattenedRules: StyleRule[],
    className: string,
    root: Document | ShadowRoot,
  ): RuleInfo | null {
    // Find or create a sheet with available space
    let targetSheet = this.findAvailableSheet(registry);

    if (!targetSheet) {
      targetSheet = this.createSheet(registry, root);
    }

    const sheetIndex = registry.sheets.indexOf(targetSheet);

    try {
      // Group rules by selector, at-rules, startingStyle and layer to combine
      // declarations. A later layer stays a rule of its own: see
      // `StyleResult.layer`.
      const groupedRules = new Map<string, StyleRule>();

      for (const rule of flattenedRules) {
        const key = `${rule.atRules?.join('|') ?? ''}||${rule.selector}||${rule.startingStyle ? '1' : '0'}||${rule.layer ?? ''}`;
        const existing = groupedRules.get(key);
        if (existing) {
          // Append declarations, preserving order
          existing.declarations = existing.declarations
            ? `${existing.declarations} ${rule.declarations}`
            : rule.declarations;
        } else {
          groupedRules.set(key, {
            selector: rule.selector,
            atRules: rule.atRules,
            startingStyle: rule.startingStyle,
            declarations: rule.declarations,
          });
        }
      }

      // Insert grouped rules
      const insertedRuleTexts: string[] = [];
      const indices: number[] = [];

      const recordInsertion = (index: number): void => {
        targetSheet.ruleCount++;
        indices.push(index);
      };

      for (const rule of groupedRules.values()) {
        const declarations = rule.declarations;
        const innerContent = rule.startingStyle
          ? `@starting-style { ${declarations} }`
          : declarations;
        const baseRule = `${rule.selector} { ${innerContent} }`;
        const fullRule = wrapAtRules(baseRule, rule.atRules);

        // Insert individual rule
        const styleElement = targetSheet.sheet;
        const styleSheet = this.getCSSSheet(targetSheet);

        if (!targetSheet.textMode && styleSheet) {
          try {
            recordInsertion(this.appendRule(targetSheet, styleSheet, fullRule));
          } catch (e) {
            // If the browser rejects the combined selector (e.g., vendor pseudo-elements),
            // try to split and insert each selector independently. Skip unsupported ones.
            const selectors = splitSelectorsSafely(rule.selector);
            if (selectors.length > 1) {
              for (const sel of selectors) {
                const singleBase = `${sel} { ${innerContent} }`;
                const singleRule = wrapAtRules(singleBase, rule.atRules);

                try {
                  recordInsertion(
                    this.appendRule(targetSheet, styleSheet, singleRule),
                  );
                } catch (singleErr) {
                  warnAboutRejectedRule(
                    registry,
                    styleSheet,
                    sel,
                    singleRule,
                    singleErr,
                  );
                }
              }
            } else {
              warnAboutRejectedRule(
                registry,
                styleSheet,
                rule.selector,
                fullRule,
                e,
              );
            }
          }
        } else if (styleElement) {
          recordInsertion(this.appendTextRule(targetSheet, fullRule));
        }

        // Report a detached style element only if there are issues and we're not using forceTextInjection
        if (
          styleElement &&
          !styleElement.parentNode &&
          !this.config.forceTextInjection
        ) {
          console.error(
            '[Tasty] SheetManager: style element is not attached to the DOM; rules will not apply.',
            { className },
          );
        }

        // Dev-only: store cssText for debugging tools
        if (this.config.devMode) insertedRuleTexts.push(fullRule);
      }

      if (indices.length === 0) {
        return null;
      }

      return {
        className,
        ruleIndex: indices[0],
        sheetIndex,
        cssText: this.config.devMode ? insertedRuleTexts : undefined,
        endRuleIndex: indices[indices.length - 1],
        indices,
      };
    } catch (error) {
      console.warn('[Tasty] Failed to insert CSS rules:', error, {
        flattenedRules,
        className,
      });
      return null;
    }
  }

  /**
   * Insert global CSS rules
   */
  insertGlobalRule(
    registry: RootRegistry,
    flattenedRules: StyleRule[],
    globalKey: string,
    root: Document | ShadowRoot,
  ): RuleInfo | null {
    // Insert the rule using the same mechanism as regular rules
    const ruleInfo = this.insertRule(registry, flattenedRules, globalKey, root);

    // Track global rules for index adjustment
    if (ruleInfo) {
      registry.globalRules.set(globalKey, ruleInfo);
    }

    return ruleInfo;
  }

  /**
   * Delete a global CSS rule by key
   */
  public deleteGlobalRule(registry: RootRegistry, globalKey: string): void {
    const ruleInfo = registry.globalRules.get(globalKey);
    if (!ruleInfo) {
      return;
    }

    // Delete the rule using the standard deletion mechanism
    this.deleteRule(registry, ruleInfo);

    // Remove from global rules tracking
    registry.globalRules.delete(globalKey);
  }

  /**
   * Delete the rules at `indices` from one sheet, and move the indices of the
   * rules after them.
   */
  private deleteIndices(
    registry: RootRegistry,
    sheetIndex: number,
    indices: number[],
  ): void {
    const sheet = registry.sheets[sheetIndex];
    if (!sheet) return;

    const deleted = sheet.textMode
      ? this.deleteTextRules(sheet, indices)
      : this.deleteSheetRules(sheet, indices);
    if (deleted.length === 0) return;

    sheet.ruleCount = Math.max(0, sheet.ruleCount - deleted.length);

    deleted.sort((a, b) => a - b);

    const shifted = (index: number): number => {
      let before = 0;
      while (before < deleted.length && deleted[before] < index) before++;
      return index - before;
    };

    const shiftRuleInfo = (info: RuleInfo): void => {
      if (info.sheetIndex !== sheetIndex || !info.indices?.length) return;

      info.indices = info.indices.map(shifted);
      info.ruleIndex = info.indices[0];
      info.endRuleIndex = info.indices[info.indices.length - 1];
    };

    registry.rules.forEach(shiftRuleInfo);
    registry.globalRules.forEach(shiftRuleInfo);

    for (const { info } of registry.keyframesCache.values()) {
      if (info.sheetIndex === sheetIndex) {
        info.ruleIndex = shifted(info.ruleIndex);
      }
    }
  }

  /**
   * Delete a CSS rule from the sheet. A class without `indices` has no rule in
   * a sheet: the server rendered it, or its rules are not written yet.
   */
  deleteRule(registry: RootRegistry, ruleInfo: RuleInfo): void {
    if (!ruleInfo.indices?.length) return;

    try {
      this.deleteIndices(registry, ruleInfo.sheetIndex, ruleInfo.indices);
    } catch (error) {
      console.warn('[Tasty] Failed to delete CSS rule:', error);
    }
  }

  /**
   * Find a sheet with available space or return null
   */
  private findAvailableSheet(registry: RootRegistry): SheetInfo | null {
    const maxRules = this.config.maxRulesPerSheet;

    if (!maxRules) {
      // No limit, use the last sheet if it exists
      const lastSheet = registry.sheets[registry.sheets.length - 1];
      return lastSheet || null;
    }

    // Find sheet with space
    for (const sheet of registry.sheets) {
      if (sheet.ruleCount < maxRules) {
        return sheet;
      }
    }

    return null; // No available sheet found
  }

  /**
   * Delete the given classes: their rules leave the sheets and every registry
   * entry pointing at them is dropped.
   *
   * Deciding *what* is unused belongs to `StyleInjector.gc()`, which owns the
   * DOM scan and the capacity policy. This only re-checks that each class is
   * still safe to delete, and reports how many were.
   *
   * @returns Number of classes actually deleted.
   */
  public deleteClasses(
    registry: RootRegistry,
    classNames: Iterable<string>,
  ): number {
    const cleanupStartTime = Date.now();

    const selected = Array.from(classNames)
      .map((className) => {
        const ruleInfo = registry.rules.get(className);
        return ruleInfo ? { className, ruleInfo } : null;
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry != null);

    if (selected.length === 0) return 0;

    const deleted = new Set<string>();
    let totalCssSize = 0;
    let totalRulesDeleted = 0;

    // Group by sheet for efficient deletion
    const rulesBySheet = new Map<
      number,
      { className: string; ruleInfo: RuleInfo }[]
    >();

    // Calculate CSS size before deletion and group rules
    for (const { className, ruleInfo } of selected) {
      const sheetIndex = ruleInfo.sheetIndex;

      // Dev-only metrics: estimate CSS size and rule count if available
      if (this.config.devMode && Array.isArray(ruleInfo.cssText)) {
        const cssSize = ruleInfo.cssText.reduce(
          (total, css) => total + css.length,
          0,
        );
        totalCssSize += cssSize;
        totalRulesDeleted += ruleInfo.cssText.length;
      }

      const rules = rulesBySheet.get(sheetIndex);
      if (rules) rules.push({ className, ruleInfo });
      else rulesBySheet.set(sheetIndex, [{ className, ruleInfo }]);
    }

    // Delete rules from each sheet (in reverse order to preserve indices)
    for (const rulesInSheet of rulesBySheet.values()) {
      // Sort by rule index in descending order for safe deletion
      rulesInSheet.sort((a, b) => b.ruleInfo.ruleIndex - a.ruleInfo.ruleIndex);

      for (const { className, ruleInfo } of rulesInSheet) {
        // SAFETY 1: Never delete a class someone pinned
        if ((registry.pinCounts.get(className) ?? 0) > 0) {
          // Class was pinned again between collection and deletion
          continue;
        }

        // SAFETY 2: Ensure rule wasn't replaced
        // Between scheduling and execution a class may have been replaced with a new RuleInfo
        const currentInfo = registry.rules.get(className);
        if (currentInfo !== ruleInfo) {
          // Rule was replaced; skip deletion of the old reference
          continue;
        }

        // SAFETY 3: Verify the sheet entry is still valid and accessible
        const sheetInfo = registry.sheets[ruleInfo.sheetIndex];
        if (!sheetInfo || (!sheetInfo.sheet && !sheetInfo.constructableSheet)) {
          // Sheet was removed or corrupted; skip this rule
          continue;
        }

        // SAFETY 4: Verify the rule storage itself is accessible.
        // Text-mode sheets are backed by `textRules`, not CSSOM, so a missing
        // CSSStyleSheet is expected there and must not block cleanup.
        const styleSheet = this.getCSSSheet(sheetInfo);
        if (!sheetInfo.textMode && !styleSheet) {
          // Stylesheet not available; skip this rule
          continue;
        }

        // SAFETY 5: Verify rule index is still within valid range
        const maxRuleIndex =
          (sheetInfo.textMode
            ? (sheetInfo.textRules?.length ?? 0)
            : (styleSheet?.cssRules.length ?? 0)) - 1;
        const startIdx = ruleInfo.ruleIndex;
        const endIdx = ruleInfo.endRuleIndex ?? ruleInfo.ruleIndex;

        if (startIdx < 0 || endIdx > maxRuleIndex || startIdx > endIdx) {
          // Rule indices are out of bounds; skip this rule
          continue;
        }

        // All safety checks passed - proceed with deletion
        this.deleteRule(registry, ruleInfo);
        registry.rules.delete(className);
        registry.pinCounts.delete(className);
        registry.unusedSince.delete(className);

        // Last class animating these keyframes: nothing refers to them now.
        for (const [key, entry] of registry.localKeyframes) {
          if (!entry.owners.delete(className)) continue;
          if (entry.owners.size === 0) {
            entry.dispose();
            registry.localKeyframes.delete(key);
          }
        }
        deleted.add(className);
      }
    }

    // Cache keys are indexed by key, not by className, so finding the ones that
    // point at a deleted class means scanning the map — once for the whole
    // batch rather than once per class.
    if (deleted.size > 0) {
      for (const [key, mappedClassName] of registry.cacheKeyToClassName) {
        if (deleted.has(mappedClassName)) {
          registry.cacheKeyToClassName.delete(key);
        }
      }
    }

    // Update metrics
    if (registry.metrics) {
      registry.metrics.bulkCleanups++;
      registry.metrics.stylesCleanedUp += deleted.size;

      // Add detailed cleanup stats to history
      registry.metrics.cleanupHistory.push({
        timestamp: cleanupStartTime,
        classesDeleted: deleted.size,
        cssSize: totalCssSize,
        rulesDeleted: totalRulesDeleted,
      });
    }

    return deleted.size;
  }

  /**
   * The CSS of one managed sheet, or `null` when it holds none this can read —
   * an empty style element, or a sheet the engine refuses to hand over.
   */
  private readSheetCSS(sheetInfo: SheetInfo): string | null {
    try {
      if (sheetInfo.sheet?.textContent) return sheetInfo.sheet.textContent;
      const sheet = this.getCSSSheet(sheetInfo);
      if (sheet) return rulesToCSS(sheet);
    } catch (error) {
      console.warn('[Tasty] Failed to read CSS from sheet:', error);
    }

    return null;
  }

  /**
   * Get the CSS text of every sheet in `registry`.
   */
  getCSSText(registry: RootRegistry): string {
    const cssChunks: string[] = [];

    for (const sheetInfo of registry.sheets) {
      const css = this.readSheetCSS(sheetInfo);
      if (css !== null) cssChunks.push(css);
    }

    return cssChunks.join('\n');
  }

  /**
   * Get cache performance metrics
   */
  getMetrics(registry: RootRegistry): CacheMetrics | null {
    if (!registry.metrics) return null;

    // `unusedHits` needs a DOM scan to be meaningful, so `StyleInjector.getMetrics()`
    // fills it in; a registry on its own cannot tell which classes are still rendered.
    return {
      ...registry.metrics,
      unusedHits: 0,
    };
  }

  /**
   * Reset cache performance metrics
   */
  resetMetrics(registry: RootRegistry): void {
    if (registry.metrics) registry.metrics = createMetrics();
  }

  /**
   * Insert keyframes rule, unless the server wrote it.
   * Returns the KeyframesInfo and the raw declarations string for property type scanning.
   */
  insertKeyframes(
    registry: RootRegistry,
    steps: KeyframesSteps,
    name: string,
    root: Document | ShadowRoot,
  ): { info: KeyframesInfo; declarations: string } | null {
    try {
      const { css: cssSteps, declarations } = formatKeyframesSteps(steps);
      const selector = `@keyframes ${name}`;

      if (isServerRule(root, { selector, declarations: cssSteps })) {
        const index = HYDRATED_RULE_INDEX;
        return {
          info: { name, ruleIndex: index, sheetIndex: index },
          declarations,
        };
      }

      let targetSheet = this.findAvailableSheet(registry);
      if (!targetSheet) {
        targetSheet = this.createSheet(registry, root);
      }

      const sheetIndex = registry.sheets.indexOf(targetSheet);
      const fullRule = `${selector} { ${cssSteps} }`;

      const styleSheet = this.getCSSSheet(targetSheet);
      const ruleIndex =
        !targetSheet.textMode && styleSheet
          ? this.appendRule(targetSheet, styleSheet, fullRule)
          : this.appendTextRule(targetSheet, fullRule);

      targetSheet.ruleCount++;

      return {
        info: {
          name,
          ruleIndex,
          sheetIndex,
          cssText: this.config.devMode ? fullRule : undefined,
        },
        declarations,
      };
    } catch (error) {
      console.warn('[Tasty] Failed to insert keyframes:', error);
      return null;
    }
  }

  /**
   * Delete keyframes rule
   */
  deleteKeyframes(registry: RootRegistry, info: KeyframesInfo): void {
    try {
      this.deleteIndices(registry, info.sheetIndex, [info.ruleIndex]);
    } catch (error) {
      console.warn('[Tasty] Failed to delete keyframes:', error);
    }
  }

  /**
   * Clean up resources for a root
   */
  cleanup(root: Document | ShadowRoot): void {
    const registry = this.rootRegistries.get(root);

    if (!registry) {
      return;
    }

    if (registry.injectionMode === 'adopted') {
      // Remove all adopted stylesheets from the shadow root
      const shadowRoot = root as ShadowRoot;

      // Collect all constructable sheets owned by this registry
      const ownedSheets = new Set<CSSStyleSheet>();
      for (const sheetInfo of registry.sheets) {
        if (sheetInfo.constructableSheet) {
          ownedSheets.add(sheetInfo.constructableSheet);
        }
      }

      // Also include the raw CSS constructable sheet
      const rawSheet = this.rawConstructableSheets.get(shadowRoot);
      if (rawSheet) {
        ownedSheets.add(rawSheet);
        this.rawConstructableSheets.delete(shadowRoot);
      }

      // Remove owned sheets from adoptedStyleSheets
      if (ownedSheets.size > 0) {
        shadowRoot.adoptedStyleSheets = shadowRoot.adoptedStyleSheets.filter(
          (s) => !ownedSheets.has(s),
        );
      }
    } else {
      // Remove all <style> elements
      for (const sheet of registry.sheets) {
        try {
          const styleElement = sheet.sheet;
          if (styleElement?.parentNode) {
            styleElement.parentNode.removeChild(styleElement);
          }
        } catch (error) {
          console.warn('[Tasty] Failed to cleanup sheet:', error);
        }
      }

      // Clean up raw CSS style element
      const rawStyleElement = this.rawStyleElements.get(root);
      if (rawStyleElement?.parentNode) {
        rawStyleElement.parentNode.removeChild(rawStyleElement);
      }
      this.rawStyleElements.delete(root);
    }

    // Clear registry
    this.rootRegistries.delete(root);
    this.activeRoots.delete(registry.root);
    this.rawCSSBlocks.delete(root);
  }

  /**
   * Check if a root uses adopted injection mode.
   */
  private isAdoptedMode(root: Document | ShadowRoot): boolean {
    const registry = this.rootRegistries.get(root);
    if (registry) return registry.injectionMode === 'adopted';
    return this.detectInjectionMode(root) === 'adopted';
  }

  /**
   * Get or create a constructable CSSStyleSheet for raw CSS in adopted mode.
   * The raw sheet is prepended to adoptedStyleSheets so it precedes tasty rules.
   */
  private getOrCreateRawAdoptedSheet(root: ShadowRoot): CSSStyleSheet {
    let sheet = this.rawConstructableSheets.get(root);

    if (!sheet) {
      sheet = createAdoptedSheet(root);
      // Prepend raw sheet before any tasty-managed sheets for cascade ordering
      root.adoptedStyleSheets = [sheet, ...root.adoptedStyleSheets];
      this.rawConstructableSheets.set(root, sheet);
      if (!this.rawCSSBlocks.has(root)) {
        this.rawCSSBlocks.set(root, new Map());
      }
    }

    return sheet;
  }

  /**
   * Get or create a dedicated style element for raw CSS
   * Raw CSS is kept separate from tasty-managed sheets to avoid index conflicts
   */
  private getOrCreateRawStyleElement(
    root: Document | ShadowRoot,
  ): HTMLStyleElement {
    let styleElement = this.rawStyleElements.get(root);

    if (!styleElement) {
      styleElement = this.createStyleElement(root, 'data-tasty-raw');

      this.rawStyleElements.set(root, styleElement);
      this.rawCSSBlocks.set(root, new Map());
    }

    return styleElement;
  }

  /**
   * Inject raw CSS text directly without parsing
   * Returns a dispose function to remove the injected CSS
   */
  injectRawCSS(css: string, root: Document | ShadowRoot): RawCSSResult {
    if (!css.trim()) {
      return {
        dispose: () => {
          /* noop */
        },
      };
    }

    // Generate unique ID for this block
    const id = `raw_${this.rawCSSCounter++}`;

    if (this.isAdoptedMode(root)) {
      this.getOrCreateRawAdoptedSheet(root as ShadowRoot);
      const blocksMap = this.rawCSSBlocks.get(root)!;

      const info: RawCSSInfo = {
        id,
        css,
        startOffset: 0,
        endOffset: css.length,
      };
      blocksMap.set(id, info);

      // Rebuild full text and apply via replaceSync
      this.rebuildRawAdoptedSheet(root as ShadowRoot);
    } else {
      const styleElement = this.getOrCreateRawStyleElement(root);
      const blocksMap = this.rawCSSBlocks.get(root)!;
      const currentContent = styleElement.textContent || '';
      const cssWithNewline = (currentContent ? '\n' : '') + css;

      styleElement.textContent = currentContent + cssWithNewline;
      blocksMap.set(id, {
        id,
        css,
        startOffset: currentContent.length,
        endOffset: currentContent.length + cssWithNewline.length,
      });
    }

    return {
      dispose: () => {
        this.disposeRawCSS(id, root);
      },
    };
  }

  /**
   * Rebuild the raw CSS constructable sheet from all tracked blocks.
   */
  private rebuildRawAdoptedSheet(root: ShadowRoot): void {
    const sheet = this.rawConstructableSheets.get(root);
    const blocksMap = this.rawCSSBlocks.get(root);
    if (!sheet || !blocksMap) return;

    sheet.replaceSync(rawBlocksToCSS(blocksMap));
  }

  /**
   * Remove a raw CSS block by ID
   */
  private disposeRawCSS(id: string, root: Document | ShadowRoot): void {
    const blocksMap = this.rawCSSBlocks.get(root);
    if (!blocksMap?.delete(id)) return;

    // Adopted mode: rebuild via replaceSync
    if (this.isAdoptedMode(root)) {
      this.rebuildRawAdoptedSheet(root as ShadowRoot);
      return;
    }

    // Style-element mode: rebuild textContent
    const styleElement = this.rawStyleElements.get(root);
    if (!styleElement) return;

    const remainingBlocks = Array.from(blocksMap.values());

    if (remainingBlocks.length === 0) {
      styleElement.textContent = '';
    } else {
      remainingBlocks.sort((a, b) => a.startOffset - b.startOffset);
      const newContent = remainingBlocks.map((block) => block.css).join('\n');
      styleElement.textContent = newContent;

      // Update offsets for remaining blocks
      let offset = 0;
      for (const block of remainingBlocks) {
        block.startOffset = offset;
        block.endOffset = offset + block.css.length;
        offset = block.endOffset + 1; // +1 for newline
      }
    }
  }

  /**
   * The CSS this injector owns in `root`, one entry per sheet, in the order the
   * engine applies them.
   *
   * `getCSSText()` walks the managed sheets only, and raw CSS has its own —
   * which sits before, after, or *between* them depending on how it got there:
   * prepended to `adoptedStyleSheets`, or wherever in `<head>` the first raw
   * injection happened to land, with every managed sheet opened afterwards
   * following it. Reporting a fixed order would describe the opposite winner
   * from the live page whenever two rules of equal specificity meet, so the raw
   * sheet is spliced in at the position the DOM actually gives it.
   */
  getOwnedCSSInOrder(
    registry: RootRegistry,
    root: Document | ShadowRoot,
  ): string[] {
    const raw = this.getRawCSSText(root);
    // Adopted mode prepends the raw sheet to `adoptedStyleSheets`, always, so
    // there is nothing to compare positions against.
    const rawElement = this.isAdoptedMode(root)
      ? null
      : this.rawStyleElements.get(root);

    let rawIndex = raw && !rawElement ? 0 : -1;
    const chunks: string[] = [];

    for (const sheetInfo of registry.sheets) {
      const css = this.readSheetCSS(sheetInfo);
      if (css === null) continue;

      if (
        rawIndex < 0 &&
        rawElement &&
        sheetInfo.sheet &&
        // DOCUMENT_POSITION_FOLLOWING: this managed sheet comes after the raw
        // one, so the raw CSS belongs in front of it.
        rawElement.compareDocumentPosition(sheetInfo.sheet) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ) {
        rawIndex = chunks.length;
      }

      chunks.push(css);
    }

    if (!raw) return chunks;

    // No managed sheet follows it: the raw CSS is last.
    chunks.splice(rawIndex < 0 ? chunks.length : rawIndex, 0, raw);

    return chunks;
  }

  /**
   * Top-level rules in the raw sheet.
   *
   * Read from the sheet the engine parsed, not from the text: a raw block is
   * one string but any number of rules, and one rule — `@keyframes`, `@media` —
   * can contain any number of blocks, so counting braces answers neither
   * question.
   */
  getRawRuleCount(root: Document | ShadowRoot): number {
    const sheet = this.isAdoptedMode(root)
      ? this.rawConstructableSheets.get(root as ShadowRoot)
      : this.rawStyleElements.get(root)?.sheet;

    try {
      return sheet?.cssRules.length ?? 0;
    } catch {
      // Sheet not readable (not yet attached, or cross-origin).
      return 0;
    }
  }

  /**
   * Get the raw CSS content
   */
  getRawCSSText(root: Document | ShadowRoot): string {
    // In adopted mode, read from the blocks map (source of truth)
    if (this.isAdoptedMode(root)) {
      const blocksMap = this.rawCSSBlocks.get(root);
      if (!blocksMap || blocksMap.size === 0) return '';
      return rawBlocksToCSS(blocksMap);
    }

    const styleElement = this.rawStyleElements.get(root);
    return styleElement?.textContent || '';
  }
}

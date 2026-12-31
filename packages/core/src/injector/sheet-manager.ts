import { createPropertyGraph } from '../properties/infer-types';
import type { PropertyGraph } from '../properties/infer-types';
import { formatKeyframesSteps } from '../ssr/format-keyframes';
import { hashAtRule } from '../utils/hash';
import { joinCSS } from '../utils/raw-css';
import { splitSelectorsSafely } from '../utils/selector-transform';
import {
  checkInDevBuild,
  checkInDevEnv,
  warnOnceInDevBuild,
} from '../utils/warnings';

import { getSheetParent, replaceServerRules } from './server-sheets';
import type { ServerPlace } from './server-sheets';
import { HYDRATED_RULE_INDEX } from './types';
import type {
  InjectionMode,
  KeyframesInfo,
  KeyframesSteps,
  RootRegistry,
  RuleInfo,
  SheetInfo,
  StyleInjectorConfig,
  StyleRule,
} from './types';

function wrapAtRules(css: string, atRules?: string[]): string {
  return (
    atRules?.reduce((wrapped, atRule) => `${atRule} { ${wrapped} }`, css) ?? css
  );
}

function rulesToCSS(sheet: CSSStyleSheet): string {
  return Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');
}

/**
 * Where the rules go that a browser reads only from the document: in a shadow
 * root, `@property` and `@font-face` have no effect.
 */
export function getDocument(root?: Document | ShadowRoot): Document {
  return root ? (root.ownerDocument ?? (root as Document)) : document;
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

interface RawCSS {
  /** The last one of the root */
  sheet: HTMLStyleElement | CSSStyleSheet;
  /** By key, in the order of the page */
  texts: Map<string, string>;
}

export class SheetManager {
  /**
   * What the configured styles say about the properties. The first style sets
   * it, because an app with only raw CSS doesn't load the style engine.
   */
  static getConfiguredGraph: () => PropertyGraph = createPropertyGraph;

  private rootRegistries = new WeakMap<Document | ShadowRoot, RootRegistry>();
  /**
   * The roots with a registry, so that background GC can iterate them all. The
   * references are weak: a shadow root goes away with its host, and one whose
   * host is out of the page for a while keeps its styles.
   */
  private activeRoots = new Set<WeakRef<Document | ShadowRoot>>();
  private config: StyleInjectorConfig;
  /** The raw CSS of each root */
  private rawCSS = new WeakMap<Document | ShadowRoot, RawCSS>();
  /** By the key of the place. `destroy()` leaves the CSS of the server. */
  serverPlaces = new Map<string, ServerPlace>();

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
   * Determine the injection mode for a root. A shadow root adopts its sheets,
   * and a document has `<style>` elements. So has a shadow root in jsdom, where
   * a sheet can be made but not adopted.
   */
  private detectInjectionMode(root: Document | ShadowRoot): InjectionMode {
    const doc = getDocument(root);

    if (
      root !== doc &&
      // A document without a window has no sheets to adopt.
      doc.defaultView &&
      'adoptedStyleSheets' in root &&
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
        keyframesCache: new Map(),
        keyframesNameToContent: new Map(),
        injectedProperties: new Map(),
        propertyGraph: createPropertyGraph(() =>
          SheetManager.getConfiguredGraph(),
        ),
        injectedFontFaces: new Set<string>(),
        namedRules: new Map(),
        globalRules: new Map(),
        unusedSince: new Map(),
        localKeyframes: new Map(),
        clientState: {},
        touchCount: 0,
        serverAtRules: new Set(),
        serverNamesRead: 0,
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
      const constructableSheet = this.adoptSheet(root as ShadowRoot);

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
   * Add a sheet to a shadow root, before the one with raw CSS. It has to come
   * from the window of the root, which can be the one of an iframe.
   */
  private adoptSheet(root: ShadowRoot): CSSStyleSheet {
    const sheet = new root.ownerDocument.defaultView!.CSSStyleSheet();
    const sheets = [...root.adoptedStyleSheets];
    const raw = sheets.indexOf(this.rawCSS.get(root)?.sheet as CSSStyleSheet);
    sheets.splice(raw < 0 ? sheets.length : raw, 0, sheet);
    root.adoptedStyleSheets = sheets;
    return sheet;
  }

  /** Create a style element and add it to the document. */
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

    // Raw CSS stays after all other rules, as on the server. The page can have
    // it before the first style, and from an injector before `configure()`.
    const raw =
      attribute === 'data-tasty' && root.querySelector('[data-tasty-raw]');
    if (raw) raw.before(style);
    else getSheetParent(root).appendChild(style);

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

  /**
   * Insert a rule, after the others of its sheet by default. Returns its index.
   *
   * `textContent` cannot be edited rule by rule, so a text-mode sheet keeps the
   * texts in `textRules`: a change before the end rebuilds the element from them.
   */
  private addRule(
    sheet: SheetInfo,
    css: string,
    index = sheet.ruleCount,
  ): number {
    const styleSheet = sheet.textMode ? null : this.getCSSSheet(sheet);
    if (styleSheet) {
      index = styleSheet.insertRule(
        css,
        Math.min(index, styleSheet.cssRules.length),
      );
    } else {
      const style = sheet.sheet!;
      sheet.textRules?.splice(index, 0, css);
      if (index < sheet.ruleCount) this.writeText(sheet);
      else style.textContent = (style.textContent || '') + '\n' + css;
    }
    sheet.ruleCount++;
    return index;
  }

  private writeText({ sheet, textRules }: SheetInfo): void {
    if (!sheet || !textRules) return;
    sheet.textContent = textRules.length ? '\n' + textRules.join('\n') : '';
  }

  /**
   * Insert CSS rules as a single block, before other rules or at the end
   */
  insertRule(
    registry: RootRegistry,
    flattenedRules: StyleRule[],
    className: string,
    root: Document | ShadowRoot,
    before?: RuleInfo,
  ): RuleInfo | null {
    try {
      const targetSheet = before
        ? registry.sheets[before.sheetIndex]
        : this.getSheet(registry, root);
      const sheetIndex = registry.sheets.indexOf(targetSheet);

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
      const indices: number[] = [];

      const insert = (rule: StyleRule, selector: string): void => {
        const { declarations } = rule;
        const css = wrapAtRules(
          `${selector} { ${rule.startingStyle ? `@starting-style { ${declarations} }` : declarations} }`,
          rule.atRules,
        );

        try {
          indices.push(
            this.addRule(
              targetSheet,
              css,
              before && before.ruleIndex + indices.length,
            ),
          );
        } catch (error) {
          // The browser drops the rule for one selector that it doesn't know,
          // such as the pseudo-element of another browser. The others stay.
          const selectors = splitSelectorsSafely(selector);
          if (selectors.length > 1) {
            for (const single of selectors) insert(rule, single);
          } else {
            warnAboutRejectedRule(
              registry,
              this.getCSSSheet(targetSheet)!,
              selector,
              css,
              error,
            );
          }
        }
      };

      for (const rule of groupedRules.values()) insert(rule, rule.selector);

      // Report a detached style element only if there are issues and we're not using forceTextInjection
      if (
        targetSheet.sheet?.parentNode === null &&
        !this.config.forceTextInjection
      ) {
        console.error(
          '[Tasty] SheetManager: style element is not attached to the DOM; rules will not apply.',
          { className },
        );
      }

      if (indices.length === 0) {
        return null;
      }

      if (before) {
        const start = before.ruleIndex;
        this.moveIndices(registry, sheetIndex, (index) =>
          index < start ? index : index + indices.length,
        );
      }

      return {
        className,
        ruleIndex: indices[0],
        sheetIndex,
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
   * Insert global CSS rules, in the place of those that the key had
   */
  insertGlobalRule(
    registry: RootRegistry,
    flattenedRules: StyleRule[],
    globalKey: string,
    root: Document | ShadowRoot,
  ): RuleInfo | null {
    const old = registry.globalRules.get(globalKey);
    const insert = (rules: StyleRule[]) =>
      this.insertRule(registry, rules, globalKey, root, old);
    // Without rules, or when the browser drops all of them, one without an
    // effect keeps the place for the next ones.
    const ruleInfo =
      insert(flattenedRules) ??
      (old || !flattenedRules.length
        ? insert([{ selector: ':not(*)', declarations: '' }])
        : null);
    if (old) this.deleteGlobalRule(registry, globalKey);

    if (ruleInfo) registry.globalRules.set(globalKey, ruleInfo);
    return ruleInfo;
  }

  /**
   * Delete a global CSS rule by key
   */
  deleteGlobalRule(registry: RootRegistry, globalKey: string): void {
    const ruleInfo = registry.globalRules.get(globalKey);
    if (ruleInfo) this.deleteRule(registry, ruleInfo);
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
    // Rules of the server have none.
    if (!sheet) return;

    const deleted = new Set(indices);
    const moved: number[] = [];
    let count = 0;
    for (let i = 0; i < sheet.ruleCount; i++) {
      moved.push(count);
      if (!deleted.has(i)) count++;
    }
    sheet.ruleCount = count;

    if (sheet.textRules) {
      sheet.textRules = sheet.textRules.filter((_, i) => !deleted.has(i));
      this.writeText(sheet);
    } else {
      const styleSheet = this.getCSSSheet(sheet);
      // From the last one, so that the other indices still fit.
      for (const index of [...deleted].sort((a, b) => b - a)) {
        // A `<style>` that was moved in the page has lost its rules.
        if (styleSheet?.cssRules[index]) styleSheet.deleteRule(index);
      }
    }

    this.moveIndices(registry, sheetIndex, (index) => moved[index]);
  }

  /** Keeps the indices of the rules of a sheet right after a change in it. */
  private moveIndices(
    registry: RootRegistry,
    sheetIndex: number,
    moved: (index: number) => number,
  ): void {
    const shiftRuleInfo = (info: RuleInfo): void => {
      if (info.sheetIndex !== sheetIndex || !info.indices?.length) return;

      info.indices = info.indices.map(moved);
      info.ruleIndex = info.indices[0];
    };

    registry.rules.forEach(shiftRuleInfo);
    registry.globalRules.forEach(shiftRuleInfo);

    for (const { info } of registry.keyframesCache.values()) {
      if (info.sheetIndex === sheetIndex) {
        info.ruleIndex = moved(info.ruleIndex);
      }
    }
  }

  /**
   * Delete a CSS rule from the sheet. A class without `indices` has no rule in
   * a sheet: the server rendered it, or its rules are not written yet.
   */
  deleteRule(registry: RootRegistry, { sheetIndex, indices }: RuleInfo): void {
    if (indices) this.deleteIndices(registry, sheetIndex, indices);
  }

  /**
   * The last sheet, or a new one if it is full. The ones before it can have
   * space too, but a new rule comes after all others.
   */
  private getSheet(
    registry: RootRegistry,
    root: Document | ShadowRoot,
  ): SheetInfo {
    const { sheets } = registry;
    const last = sheets.at(-1);
    const max = this.config.maxRulesPerSheet || Infinity;
    if (last && last.ruleCount < max) return last;

    // Otherwise a page that changes all day collects empty ones. The index of
    // the others can't change: their rules have it.
    sheets.forEach(({ ruleCount, sheet }, index) => {
      if (sheet && !ruleCount) {
        sheet.remove();
        delete sheets[index];
      }
    });
    return this.createSheet(registry, root);
  }

  /**
   * Delete classes: their rules leave the sheets, and the registry forgets them.
   * `StyleInjector.gc()` decides which ones can go.
   */
  deleteClasses(registry: RootRegistry, classNames: string[]): void {
    const deleted = new Set(classNames);
    // All rules of a sheet at once: each change of a text writes all of it.
    const indices: number[][] = registry.sheets.map(() => []);

    for (const className of deleted) {
      const info = registry.rules.get(className)!;
      indices[info.sheetIndex].push(...info.indices!);
      registry.rules.delete(className);
      registry.pinCounts.delete(className);
      registry.unusedSince.delete(className);
    }
    indices.forEach((list, sheetIndex) => {
      if (list.length) this.deleteIndices(registry, sheetIndex, list);
    });

    for (const [key, className] of registry.cacheKeyToClassName) {
      if (deleted.has(className)) registry.cacheKeyToClassName.delete(key);
    }

    // With the last class that animates them, keyframes go too.
    for (const [key, { owners, dispose }] of registry.localKeyframes) {
      const { size } = owners;
      for (const owner of owners) if (deleted.has(owner)) owners.delete(owner);
      if (size && !owners.size) {
        dispose();
        registry.localKeyframes.delete(key);
      }
    }
  }

  /**
   * Get the CSS text of every sheet in `registry`.
   */
  getCSSText(registry: RootRegistry): string {
    const cssChunks: string[] = [];

    registry.sheets.forEach((sheetInfo) => {
      try {
        const text = sheetInfo.sheet?.textContent;
        const sheet = text ? null : this.getCSSSheet(sheetInfo);
        if (text) cssChunks.push(text);
        else if (sheet) cssChunks.push(rulesToCSS(sheet));
      } catch (error) {
        console.warn('[Tasty] Failed to read CSS from sheet:', error);
      }
    });

    return cssChunks.join('\n');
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
      const fullRule = `@keyframes ${name} { ${cssSteps} }`;

      if (registry.serverAtRules.has(hashAtRule(fullRule))) {
        const index = HYDRATED_RULE_INDEX;
        return {
          info: { name, ruleIndex: index, sheetIndex: index },
          declarations,
        };
      }

      const sheet = this.getSheet(registry, root);

      return {
        info: {
          name,
          ruleIndex: this.addRule(sheet, fullRule),
          sheetIndex: registry.sheets.indexOf(sheet),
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
    this.deleteIndices(registry, info.sheetIndex, [info.ruleIndex]);
  }

  /**
   * Clean up resources for a root
   */
  cleanup(root: Document | ShadowRoot): void {
    const registry = this.rootRegistries.get(root);

    if (!registry) {
      return;
    }

    const raw = this.rawCSS.get(root)?.sheet;
    this.rawCSS.delete(root);

    if (registry.injectionMode === 'adopted') {
      // Leave the sheets that the page adopted itself
      const shadowRoot = root as ShadowRoot;
      const ownedSheets = new Set(
        registry.sheets.map((sheetInfo) => sheetInfo.constructableSheet),
      ).add(raw as CSSStyleSheet);
      shadowRoot.adoptedStyleSheets = shadowRoot.adoptedStyleSheets.filter(
        (sheet) => !ownedSheets.has(sheet),
      );
    } else {
      // Remove all <style> elements
      registry.sheets.forEach(({ sheet }) => sheet?.remove());
      (raw as HTMLStyleElement | undefined)?.remove();
    }

    // The rules of the server come back.
    if (root === document) {
      for (const place of this.serverPlaces.values()) {
        if (!replaceServerRules(place, place.css)) place.rules = undefined;
      }
    }

    // Clear registry
    this.rootRegistries.delete(root);
    this.activeRoots.delete(registry.root);
  }

  /**
   * Write the raw CSS of a key. It stays where the key had other CSS before.
   * Without `css`, delete it.
   */
  setRawCSS(root: Document | ShadowRoot, key: string, css?: string): void {
    let raw = this.rawCSS.get(root);

    if (css !== undefined) {
      if (!raw) {
        const isAdopted = this.getRegistry(root).injectionMode === 'adopted';
        raw = {
          sheet: isAdopted
            ? this.adoptSheet(root as ShadowRoot)
            : this.createStyleElement(root, 'data-tasty-raw'),
          texts: new Map(),
        };
        this.rawCSS.set(root, raw);
      }
      raw.texts.set(key, css);
    } else if (!raw?.texts.delete(key)) {
      return;
    }

    const text = this.getRawCSSText(root);
    const { sheet } = raw;
    if ('replaceSync' in sheet) sheet.replaceSync(text);
    else sheet.textContent = text;
  }

  /**
   * Get the raw CSS content
   */
  getRawCSSText(root: Document | ShadowRoot): string {
    return joinCSS(this.rawCSS.get(root)?.texts.values() ?? []);
  }
}

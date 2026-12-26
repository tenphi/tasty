/**
 * Style injector that works with structured style objects
 * Eliminates CSS string parsing for better performance
 */

import { inferProperties, resolveProperty } from '../config-resources';
import type { StyleResult } from '../pipeline';
import { getEffectiveDefinition } from '../properties';
import { hashString } from '../utils/hash';
import { isDevEnv } from '../utils/is-dev-env';
import { warnNameConflict, warnOnceDev } from '../utils/warnings';
import {
  DEFAULT_NAME_PREFIX,
  makeClassName,
  makeKeyframeName,
  rscClassRegexGlobal,
  tastyClassRegex,
  validateNamePrefix,
} from '../utils/name-prefix';
import { getAnimatedRules } from '../ssr/format-keyframes';
import { formatPropertyDeclarations } from '../ssr/format-property';

import {
  enqueueStyleWrite,
  flushStyles,
  isBatchWindowOpen,
  warnBatchProviderMissing,
} from './batch';
import type { QueuedWrite } from './batch';
import { getDocument, SheetManager } from './sheet-manager';
import { fontFaceContentHash, formatFontFaceDeclarations } from '../font-face';
import { formatCounterStyleDeclarations } from '../counter-style';
import {
  formatFunctionDeclarations,
  formatFunctionPrelude,
  parseFunctionName,
} from '../functions';
import {
  HYDRATED_RULE_INDEX,
  PENDING_RULE_INDEX,
  PLACEHOLDER_RULE_INDEX,
} from './types';
import type {
  CacheMetrics,
  CounterStyleDescriptors,
  FontFaceDescriptors,
  FunctionDefinition,
  GCOptions,
  GlobalInjectResult,
  InjectOptions,
  InjectResult,
  KeyframesCacheEntry,
  KeyframesInfo,
  KeyframesResult,
  KeyframesSteps,
  PropertyDefinition,
  RawCSSResult,
  RootRegistry,
  RuleInfo,
  StyleInjectorConfig,
  StyleRule,
} from './types';

/**
 * How long a class is left alone after it was last known to be wanted.
 * Long enough that a render cannot plausibly still be waiting to commit one.
 */
const DEFAULT_GC_GRACE = 10_000;

/** Dispose handle handed back for injections that took no pin. */
const noop = () => {
  /* nothing to release */
};

/**
 * Placeholder `KeyframesInfo` for a cache entry reserved by a batched write and
 * not yet backed by a real rule. Only ever read through `entry.pending`, which
 * is checked before the info is used.
 */
const EMPTY_KEYFRAMES_INFO = {
  name: '',
  ruleIndex: PENDING_RULE_INDEX,
  sheetIndex: PENDING_RULE_INDEX,
} as unknown as KeyframesInfo;

/**
 * Extract class names from the `<style>` tags of Server Components that React
 * moved to the head, where they stay. The ones next to an element, which a page
 * with a nonce has, leave with it, so a class there can lose its rules.
 * The doubled-specificity pattern `.tXXX.tXXX` makes extraction reliable.
 */
function extractRSCClassNames(rscClassRegex: RegExp): string[] {
  if (typeof document === 'undefined') return [];
  const styles = document.querySelectorAll('style[data-precedence="tasty"]');
  if (styles.length === 0) return [];

  const classSet = new Set<string>();
  for (const style of styles) {
    const text = style.textContent;
    if (!text) continue;
    let match: RegExpExecArray | null;
    rscClassRegex.lastIndex = 0;
    while ((match = rscClassRegex.exec(text)) !== null) {
      classSet.add(match[1]);
    }
  }
  return Array.from(classSet);
}

/**
 * Lazily sync server-rendered class names into the client registry.
 *
 * Sources:
 * 1. `window.__TASTY__` — pushed by SSR/RSC streaming scripts
 * 2. The `<style>` tags of Server Components in the head
 *
 * Called inside `inject()` / `allocateClassName()` to pick up
 * class names rendered on the server (including during SPA navigation).
 */
function syncServerClasses(
  registry: RootRegistry,
  rscClassRegex: RegExp,
): void {
  if (typeof window === 'undefined') return;

  // Source 1: window.__TASTY__ (SSR streaming scripts)
  const classes = window.__TASTY__;
  if (classes && classes.length > registry.serverClassSyncIndex) {
    for (let i = registry.serverClassSyncIndex; i < classes.length; i++) {
      registerHydratedClass(registry, classes[i]);
    }
    registry.serverClassSyncIndex = classes.length;
  }

  // Source 2: the <style> tags of Server Components
  if (!registry.rscStylesScanned) {
    registry.rscStylesScanned = true;
    for (const cls of extractRSCClassNames(rscClassRegex)) {
      registerHydratedClass(registry, cls);
    }
  }
}

function registerHydratedClass(
  registry: RootRegistry,
  className: string,
): void {
  if (registry.rules.has(className)) return;
  registry.rules.set(className, {
    className,
    ruleIndex: HYDRATED_RULE_INDEX,
    sheetIndex: HYDRATED_RULE_INDEX,
  });
  registry.pinCounts.set(className, 0);
}

/**
 * The rule for a property in the CSS of the server. The browser can't know it
 * otherwise: it doesn't read the styles of a hydrated class, and a part of the
 * page can have no component in the browser. The last one applies.
 */
function findServerProperty(
  root: Document,
  cssName: string,
): CSSPropertyRule | undefined {
  let found: CSSPropertyRule | undefined;

  for (const sheet of root.styleSheets) {
    const owner = sheet.ownerNode as Element | null;
    if (!owner?.hasAttribute?.('data-tastyle-ssr')) continue;

    try {
      for (const rule of sheet.cssRules) {
        // The collector writes them before the other rules.
        if (!('inherits' in rule)) break;
        if ((rule as CSSPropertyRule).name === cssName) {
          found = rule as CSSPropertyRule;
        }
      }
    } catch {
      // The sheet comes from another origin.
    }
  }
  return found;
}

/**
 * Whether a rule of the server looks like one for an inferred type. Nothing
 * marks it in the CSS, so this is also true for a definition with the same
 * content. Another definition of that property then wins over it.
 */
const isInferredRule = ({ inherits, initialValue }: CSSPropertyRule) =>
  inherits && /^(0(px|deg|s)?|transparent)$/.test(initialValue ?? '');

/** A class name reserved by `allocateClassName()` whose CSS was never injected. */
function isPreAllocated(ruleInfo: RuleInfo): boolean {
  return (
    ruleInfo.ruleIndex === PLACEHOLDER_RULE_INDEX &&
    ruleInfo.sheetIndex === PLACEHOLDER_RULE_INDEX
  );
}

export class StyleInjector {
  private sheetManager: SheetManager;
  private config: StyleInjectorConfig;
  private globalRuleCounter = 0;
  /** Cancels the scheduled sweep, whichever timer scheduled it. */
  private cancelPendingGC: (() => void) | null = null;
  private namePrefix: string;
  private classRegex: RegExp;
  private rscClassRegex: RegExp;

  /**
   * Bumped whenever class rules are deleted — by `gc()`, `cleanup()` or
   * `destroy()` — so a cache of class names handed out earlier, such as a
   * `tasty()` factory's, knows they may no longer have rules behind them.
   */
  evictions = 0;

  /**
   * Stands for what is on the page now. `destroy()` replaces it, so the next
   * style writes the configured ones again.
   */
  page = {};

  /** @internal — exposed for debug utilities only */
  get _sheetManager(): SheetManager {
    return this.sheetManager;
  }

  /** Register inferable custom properties used by a set of declarations. */
  inferProperties(
    rules: readonly { declarations?: string }[],
    options?: { root?: Document | ShadowRoot },
  ): void {
    if (this.config.autoPropertyTypes === false) return;

    const doc = getDocument(options?.root || document);
    const registry = this.sheetManager.getRegistry(doc);

    // Another document has none of the configured ones, and keyframes can come
    // before the first style, which writes them.
    inferProperties(
      rules,
      (name) => registry.injectedProperties.has(name),
      (name, definition, isInferred) =>
        this.insertProperty(doc, name, definition, isInferred),
    );
  }

  /**
   * Whether sheet writes should be queued instead of applied immediately.
   *
   * Only ever true on the client: SSR collects CSS as text and the RSC path
   * returns it as strings, so neither has a live sheet to batch writes against.
   *
   * In the default `true` mode a write is only queued inside an open batch
   * window — a commit in which `<TastyBatchProvider>` rendered and will
   * therefore flush in its insertion effect, before any layout effect can
   * measure. Everything else falls through to a synchronous write, so enabling
   * the flag cannot make a `useLayoutEffect` read an unstyled element.
   * `'always'` drops the gate and accepts that trade for wider coverage.
   */
  private get batching(): boolean {
    const mode = this.config.batchInjection;
    if (!mode || typeof document === 'undefined') return false;
    if (mode === 'always') return true;
    if (isBatchWindowOpen()) return true;
    warnBatchProviderMissing();
    return false;
  }

  /**
   * Apply a sheet write now, or queue it when batching is on.
   * Returns the queue handle when deferred, so the caller can cancel it if it
   * disposes before the flush.
   */
  private writeSheet(task: () => void): QueuedWrite | null {
    if (this.batching) return enqueueStyleWrite(task);
    task();
    return null;
  }

  /**
   * Insert a global (non-class) rule, honouring batching.
   *
   * `onApplied` records the caller's dedupe bookkeeping. When the write is
   * queued it runs eagerly, so a repeat call before the flush bails out instead
   * of queueing the same rule twice — the same reasoning as
   * `insertProperty`'s eager marking. When written synchronously it runs
   * only on success, preserving the existing retry-on-failure behaviour.
   */
  private writeGlobalRule(
    registry: RootRegistry,
    rules: StyleRule[],
    key: string,
    root: Document | ShadowRoot,
    onApplied?: () => void,
  ): void {
    if (this.batching) {
      onApplied?.();
      enqueueStyleWrite(() => {
        this.sheetManager.insertGlobalRule(registry, rules, key, root);
      });
      return;
    }
    const info = this.sheetManager.insertGlobalRule(registry, rules, key, root);
    if (info) onApplied?.();
  }

  constructor(config: StyleInjectorConfig = {}) {
    if (config.namePrefix !== undefined) {
      validateNamePrefix(config.namePrefix);
    }
    this.config = config;
    this.sheetManager = new SheetManager(config);
    this.namePrefix = config.namePrefix ?? DEFAULT_NAME_PREFIX;
    this.classRegex = tastyClassRegex(this.namePrefix);
    this.rscClassRegex = rscClassRegexGlobal(this.namePrefix);
  }

  /**
   * Generate a deterministic class name from a cache key using content hash.
   * The same cache key always produces the same class name across environments
   * with the same `namePrefix`.
   */
  private generateClassName(cacheKey: string): string {
    return makeClassName(this.namePrefix, hashString(cacheKey));
  }

  /**
   * Check if `className` was hydrated from server-rendered styles and,
   * if so, wire the cacheKey mapping. Returns true on hit.
   */
  private tryHydratedHit(
    registry: RootRegistry,
    cacheKey: string,
    className: string,
  ): boolean {
    // The CSS of the server is in the page, where a shadow root doesn't see it.
    if (registry !== this.sheetManager.getRegistry(document)) return false;

    syncServerClasses(registry, this.rscClassRegex);
    const rule = registry.rules.get(className);
    if (
      rule &&
      rule.ruleIndex === HYDRATED_RULE_INDEX &&
      rule.sheetIndex === HYDRATED_RULE_INDEX
    ) {
      registry.cacheKeyToClassName.set(cacheKey, className);
      return true;
    }
    return false;
  }

  /**
   * Allocate a className for a cacheKey without injecting styles yet.
   * This allows separating className allocation (render phase) from style injection (insertion phase).
   */
  allocateClassName(
    cacheKey: string,
    options?: { root?: Document | ShadowRoot },
  ): { className: string; isNewAllocation: boolean } {
    const root = options?.root || document;
    const registry = this.sheetManager.getRegistry(root);

    // Check if we can reuse existing className for this cache key
    if (registry.cacheKeyToClassName.has(cacheKey)) {
      const className = registry.cacheKeyToClassName.get(cacheKey)!;
      return {
        className,
        isNewAllocation: false,
      };
    }

    // Generate deterministic className from cache key
    const className = this.generateClassName(cacheKey);

    // Check if this className was hydrated from server-rendered styles
    if (this.tryHydratedHit(registry, cacheKey, className)) {
      return { className, isNewAllocation: false };
    }

    // Hash collision guard: another cache key already owns this class name
    const existingRule = registry.rules.get(className);
    if (existingRule) {
      warnOnceDev(
        `hash-collision:${className}`,
        `Hash collision: cache keys produce the same class "${className}". Styles may be incorrect.`,
      );
      // Treat as already allocated to avoid overwriting
      registry.cacheKeyToClassName.set(cacheKey, className);
      return { className, isNewAllocation: false };
    }

    // Create placeholder RuleInfo to reserve the className
    const placeholderRuleInfo = {
      className,
      ruleIndex: PLACEHOLDER_RULE_INDEX,
      sheetIndex: PLACEHOLDER_RULE_INDEX,
    };

    // Store RuleInfo only once by className, and map cacheKey separately
    registry.rules.set(className, placeholderRuleInfo);
    registry.cacheKeyToClassName.set(cacheKey, className);

    return {
      className,
      isNewAllocation: true,
    };
  }

  /**
   * Hand a class that is already injected — or queued for a batched write — to
   * another caller: record the reference, write nothing.
   */
  private reuseInjected(
    registry: RootRegistry,
    className: string,
    pin: boolean,
  ): InjectResult {
    // Handing the class to a render makes it wanted again: clearing the cold
    // mark puts it back in band 1/3, so a sweep cannot take it out from under
    // a render that has not committed yet. A `delete` that misses is what the
    // live case costs, which is nothing.
    registry.unusedSince.delete(className);

    if (pin) {
      const pins = registry.pinCounts.get(className) || 0;
      registry.pinCounts.set(className, pins + 1);
    }

    // Update metrics
    if (registry.metrics) {
      registry.metrics.hits++;
    }

    return {
      className,
      dispose: pin ? () => this.unpin(className, registry) : noop,
    };
  }

  /**
   * Inject styles from StyleResult objects
   */
  inject(rules: StyleResult[], options?: InjectOptions): InjectResult {
    const root = options?.root || document;
    const registry = this.sheetManager.getRegistry(root);
    // `pin: false` injects without holding the class: the caller keeps no handle
    // and lets the DOM decide when the class is done (see `gc()`).
    const pin = options?.pin ?? true;

    if (rules.length === 0) {
      return {
        className: '',
        dispose: () => {
          /* noop */
        },
      };
    }

    // Rules are now in StyleRule format directly

    // Check if we can reuse based on cache key
    const cacheKey = options?.cacheKey;
    let className: string;

    if (cacheKey && registry.cacheKeyToClassName.has(cacheKey)) {
      // Reuse existing class for this cache key
      className = registry.cacheKeyToClassName.get(cacheKey)!;

      // Queued for a batched write or already in a sheet: record the
      // reference. Injecting again would duplicate every rule. A placeholder
      // means the name was pre-allocated but its CSS never injected, so that
      // falls through and is injected now.
      if (!isPreAllocated(registry.rules.get(className)!)) {
        return this.reuseInjected(registry, className, pin);
      }
    } else if (cacheKey) {
      // Generate deterministic className from cache key
      className = this.generateClassName(cacheKey);

      // Check if this className was hydrated from server-rendered styles
      if (this.tryHydratedHit(registry, cacheKey, className)) {
        if (pin) {
          registry.pinCounts.set(
            className,
            (registry.pinCounts.get(className) || 0) + 1,
          );
        }

        if (registry.metrics) {
          registry.metrics.hits++;
        }

        return {
          className,
          dispose: pin ? () => this.unpin(className, registry) : noop,
        };
      }
    } else {
      // No cache key — generate from the whole rules. Two of them can differ
      // only in the condition: `atRules`, `rootPrefix` or `startingStyle`.
      className = this.generateClassName(JSON.stringify(rules));

      // The same rules name the same class, so this is a repeat: reuse it,
      // as a cache key hit does, rather than write every rule a second time
      // and reset the pins its earlier callers hold.
      const existing = registry.rules.get(className);
      if (existing && !isPreAllocated(existing)) {
        return this.reuseInjected(registry, className, pin);
      }
    }

    // Process rules: handle needsClassName flag and apply specificity
    const rulesToInsert = rules.map((rule) => {
      let newSelector = rule.selector;

      // If rule needs className prepended
      if (rule.needsClassName) {
        // Handle multiple selectors (separated by ||| for OR conditions)
        const selectorParts = newSelector ? newSelector.split('|||') : [''];

        const classPrefix = `.${className}.${className}`;

        newSelector = selectorParts
          .map((part) => {
            const classSelector = part ? `${classPrefix}${part}` : classPrefix;

            // If there's a root prefix, add it before the class selector
            if (rule.rootPrefix) {
              return `${rule.rootPrefix} ${classSelector}`;
            }
            return classSelector;
          })
          .join(', ');
      }

      return {
        ...rule,
        selector: newSelector,
        needsClassName: undefined, // Remove the flag after processing
        rootPrefix: undefined, // Remove rootPrefix after processing
      };
    });

    // The sheet write, plus the `@property` auto-registration that the rules'
    // declarations may trigger. Kept together in one closure so batching moves
    // them as a unit and the sheet ends up in the same order either way.
    const applySheetWrite = (): RuleInfo | null => {
      // Auto-register @property for custom properties with inferable types.
      // Colors are detected by --*-color name pattern, numeric types by value.
      this.inferProperties(rulesToInsert, { root });

      // Insert rules using existing sheet manager
      const ruleInfo = this.sheetManager.insertRule(
        registry,
        rulesToInsert,
        className,
        root,
      );

      if (!ruleInfo) {
        // Update metrics
        if (registry.metrics) {
          registry.metrics.misses++;
        }
        return null;
      }

      // Store in registry. Setting the cacheKey mapping is idempotent when the
      // class was pre-allocated, so both paths can share one branch.
      registry.rules.set(className, ruleInfo);
      if (cacheKey) {
        registry.cacheKeyToClassName.set(cacheKey, className);
      }

      // Update metrics
      if (registry.metrics) {
        registry.metrics.totalInsertions++;
        registry.metrics.misses++;
      }

      return ruleInfo;
    };

    if (this.batching) {
      // Reserve the class name before returning so a repeat inject() with the
      // same cacheKey — very common, one per sibling component — takes the
      // PENDING short-circuit above instead of queueing the same rules again.
      registry.rules.set(className, {
        className,
        ruleIndex: PENDING_RULE_INDEX,
        sheetIndex: PENDING_RULE_INDEX,
      });
      if (cacheKey) {
        registry.cacheKeyToClassName.set(cacheKey, className);
      }
      if (pin) {
        registry.pinCounts.set(className, 1);
      }
      registry.unusedSince.set(className, Date.now());

      const queued = enqueueStyleWrite(() => {
        if (applySheetWrite()) return;
        // Insertion failed. Fall back to the "allocated but not injected"
        // state so a later render retries, matching the unbatched path.
        registry.rules.set(className, {
          className,
          ruleIndex: PLACEHOLDER_RULE_INDEX,
          sheetIndex: PLACEHOLDER_RULE_INDEX,
        });
      });

      return {
        className,
        dispose: pin
          ? () => {
              // Still queued and this was the only owner: drop the write and the
              // reservation rather than leaving an orphan rule for GC to find.
              if (
                !queued.done &&
                registry.pinCounts.get(className) === 1 &&
                registry.rules.get(className)?.ruleIndex === PENDING_RULE_INDEX
              ) {
                queued.cancelled = true;
                registry.rules.delete(className);
                if (cacheKey) {
                  registry.cacheKeyToClassName.delete(cacheKey);
                }
                registry.pinCounts.set(className, 0);
                return;
              }
              this.unpin(className, registry);
            }
          : noop,
      };
    }

    if (!applySheetWrite()) {
      return {
        className,
        dispose: () => {
          /* noop */
        },
      };
    }

    if (pin) {
      registry.pinCounts.set(className, 1);
    }
    registry.unusedSince.set(className, Date.now());

    return {
      className,
      dispose: pin ? () => this.unpin(className, registry) : noop,
    };
  }

  /**
   * Inject global styles (rules without a generated tasty class selector)
   * This ensures we don't reserve a tasty class name (t{number}) for global rules,
   * which could otherwise collide with element-level styles and break lookups.
   */
  injectGlobal(
    rules: StyleResult[],
    options?: { root?: Document | ShadowRoot },
  ): GlobalInjectResult {
    const root = options?.root || document;
    const registry = this.sheetManager.getRegistry(root);

    if (!rules || rules.length === 0) {
      return {
        dispose: () => {
          /* noop */
        },
      };
    }

    // Use a non-tasty identifier to avoid any collisions with .t{number} classes
    const key = `global:${this.globalRuleCounter++}`;

    // The `@property` auto-registration inserts rules of its own, so it stays in
    // the same queue slot as the rules that triggered it. Global rules are style
    // rules and do take part in the cascade, so they share the one FIFO with
    // component rules — that is what keeps sheet order identical to unbatched
    // output, and equal-specificity rules resolve by document order.
    const applyWrite = (): RuleInfo | null => {
      // Auto-register @property for custom properties in global rules
      this.inferProperties(rules, { root });

      const inserted = this.sheetManager.insertGlobalRule(
        registry,
        rules as unknown as StyleRule[],
        key,
        root,
      );

      if (registry.metrics) {
        registry.metrics.totalInsertions++;
      }

      return inserted;
    };

    if (this.batching) {
      let info: RuleInfo | null = null;
      const queued = enqueueStyleWrite(() => {
        info = applyWrite();
      });

      return {
        dispose: () => {
          // Cancel instead of deleting a rule that never made it into a sheet.
          if (!queued.done) {
            queued.cancelled = true;
            return;
          }
          if (info) this.sheetManager.deleteGlobalRule(registry, key);
        },
      };
    }

    const info = applyWrite();

    return {
      dispose: () => {
        if (info) this.sheetManager.deleteGlobalRule(registry, key);
      },
    };
  }

  /**
   * Inject raw CSS text directly without parsing
   * This is a low-overhead alternative to createGlobalStyle for raw CSS
   * The CSS is inserted into a separate style element to avoid conflicts with tasty's chunking
   */
  injectRawCSS(
    css: string,
    options?: { root?: Document | ShadowRoot },
  ): RawCSSResult {
    const root = options?.root || document;

    if (!this.batching) {
      return this.sheetManager.injectRawCSS(css, root);
    }

    // Raw CSS is arbitrary and does take part in the cascade, so it goes through
    // the same FIFO as component and global rules.
    let result: RawCSSResult | null = null;
    const queued = enqueueStyleWrite(() => {
      result = this.sheetManager.injectRawCSS(css, root);
    });

    return {
      dispose: () => {
        if (!queued.done) {
          queued.cancelled = true;
          return;
        }
        result?.dispose();
      },
    };
  }

  /**
   * Get raw CSS text for SSR
   */
  getRawCSSText(options?: { root?: Document | ShadowRoot }): string {
    flushStyles();
    const root = options?.root || document;
    return this.sheetManager.getRawCSSText(root);
  }

  /**
   * Take a reference on local `@keyframes`, under the deterministic names the
   * caller resolved.
   *
   * One reference per distinct set of steps, shared by every class that ends up
   * animating it, so a repeat render takes nothing further. Ownership is
   * assigned by `ownKeyframes()` once the rules exist to be inspected.
   */
  holdKeyframes(
    steps: Record<string, KeyframesSteps>,
    names: Map<string, string>,
    options?: { root?: Document | ShadowRoot },
  ): Map<string, string> {
    const root = options?.root || document;
    const registry = this.sheetManager.getRegistry(root);
    // Authored name -> the entry key holding it, so a chunk that runs the
    // animation can be recorded as an owner.
    const keys = new Map<string, string>();

    for (const [authored, definition] of Object.entries(steps)) {
      const resolved = names.get(authored) ?? authored;
      let entry = registry.localKeyframes.get(resolved);

      if (!entry) {
        const injected = this.keyframes(definition, { name: resolved, root });
        entry = {
          name: injected.toString(),
          dispose: injected.dispose,
          owners: new Set(),
        };
        registry.localKeyframes.set(resolved, entry);
      }

      keys.set(authored, resolved);
    }

    return keys;
  }

  /**
   * Record that `className` animates these keyframes, so the reference is
   * released when the last such class is collected.
   *
   * Only classes whose rules actually reference the animation should be here:
   * a class that merely rendered alongside one would otherwise keep the
   * keyframes alive for as long as it lives.
   */
  ownKeyframes(
    key: string,
    className: string,
    options?: { root?: Document | ShadowRoot },
  ): void {
    const registry = this.sheetManager.getRegistry(options?.root || document);
    registry.localKeyframes.get(key)?.owners.add(className);
  }

  /**
   * Register the properties that keyframes set to a token of the element that
   * they animate, once for each set of classes that such an element has.
   */
  inferAnimatedProperties(
    keyframes: Iterable<KeyframesSteps>,
    chunks: readonly { className: string; rules: StyleResult[] }[],
    options?: { root?: Document | ShadowRoot },
  ): void {
    const root = options?.root || document;
    const { animatedClasses } = this.sheetManager.getRegistry(root);
    const classes = chunks.map(({ className }) => className).join(' ');
    if (animatedClasses.has(classes)) return;

    animatedClasses.add(classes);
    const rules = chunks.flatMap((chunk) => chunk.rules);
    this.inferProperties(getAnimatedRules(keyframes, rules), { root });
  }

  /**
   * Release one pin on a className. At zero pins the class is not deleted — it
   * stays cached and collectible, and `gc()` decides when it actually goes.
   */
  private unpin(className: string, registry: RootRegistry): void {
    const pins = registry.pinCounts.get(className);
    if (pins == null || pins <= 0) {
      return;
    }

    const remaining = pins - 1;
    registry.pinCounts.set(className, remaining);

    if (remaining === 0 && registry.metrics) {
      registry.metrics.totalUnused++;
    }
  }

  /**
   * Remove every style that is neither in the DOM nor referenced by an
   * outstanding `inject()` handle, ignoring the GC capacity threshold.
   */
  cleanup(root?: Document | ShadowRoot): void {
    this.gc({ root, force: true });
  }

  /**
   * Get the CSS text of every sheet for `root`. Needs a DOM.
   */
  getCSSText(options?: { root?: Document | ShadowRoot }): string {
    flushStyles();
    const root = options?.root || document;
    const registry = this.sheetManager.getRegistry(root);
    return this.sheetManager.getCSSText(registry);
  }

  /**
   * Get CSS only for the provided tasty classNames (e.g., ["t0","t3"])
   */
  getCSSTextForClasses(
    classNames: Iterable<string>,
    options?: { root?: Document | ShadowRoot },
  ): string {
    flushStyles();
    const root = options?.root || document;
    const registry = this.sheetManager.getRegistry(root);

    const cssChunks: string[] = [];
    for (const cls of classNames) {
      const info = registry.rules.get(cls);
      if (info) {
        // Always prefer reading from the live stylesheet, since indices can change
        const sheet = registry.sheets[info.sheetIndex];
        const styleSheet = sheet ? this.sheetManager.getCSSSheet(sheet) : null;
        if (styleSheet) {
          const start = Math.max(0, info.ruleIndex);
          const end = Math.min(
            styleSheet.cssRules.length - 1,
            (info.endRuleIndex as number) ?? info.ruleIndex,
          );
          // Additional validation: ensure indices are valid and in correct order
          if (
            start >= 0 &&
            end >= start &&
            start < styleSheet.cssRules.length
          ) {
            for (let i = start; i <= end; i++) {
              const rule = styleSheet.cssRules[i] as CSSRule | undefined;
              if (rule) cssChunks.push(rule.cssText);
            }
          }
        } else if (info.cssText && info.cssText.length) {
          // Fallback in environments without CSSOM access
          cssChunks.push(...info.cssText);
        }
      }
    }
    return cssChunks.join('\n');
  }

  /**
   * Get cache performance metrics
   */
  getMetrics(options?: { root?: Document | ShadowRoot }): CacheMetrics | null {
    // Batched insertions only count themselves once they reach a sheet, so a read
    // taken mid-window would report a torn picture: `hits` already advanced,
    // `totalInsertions` not yet.
    flushStyles();
    const root = options?.root || document;
    const registry = this.sheetManager.getRegistry(root);
    const metrics = this.sheetManager.getMetrics(registry);

    if (metrics && typeof document !== 'undefined') {
      metrics.unusedHits = this.collectUnused(registry, root).length;
    }

    return metrics;
  }

  /**
   * Reset cache performance metrics
   */
  resetMetrics(options?: { root?: Document | ShadowRoot }): void {
    const root = options?.root || document;
    const registry = this.sheetManager.getRegistry(root);
    this.sheetManager.resetMetrics(registry);
  }

  /**
   * Define a CSS @property custom property.
   *
   * The name is a token:
   * - `$name` → defines `--name`
   * - `#name` → defines `--name-color` (auto-sets syntax: '<color>', defaults initialValue: 'transparent')
   *
   * Example: `property('$rotation', { syntax: '<angle>', initialValue: '0deg' })`
   *
   * It has no dispose: the property is global. The definition of `configure()`
   * or of Tasty itself wins, and without one the first. Another one is ignored.
   * A type that Tasty inferred from a value gives way to a definition.
   */
  property(
    name: string,
    options?: PropertyDefinition & {
      root?: Document | ShadowRoot;
    },
  ): void {
    const property = resolveProperty(name, options ?? {});
    if (property) {
      this.insertProperty(
        getDocument(options?.root),
        property.cssName,
        property.definition,
      );
    }
  }

  /**
   * Write the `@property` rule for a CSS name, unless the document has one. A
   * definition replaces the rule for an inferred type.
   *
   * @internal
   */
  insertProperty(
    root: Document,
    cssName: string,
    definition: PropertyDefinition,
    isInferred = false,
  ): void {
    const registry = this.sheetManager.getRegistry(root);
    const isWeak = registry.injectedProperties.get(cssName);
    if (isWeak === false || (isWeak && isInferred)) return;

    const rule = {
      selector: `@property ${cssName}`,
      declarations: formatPropertyDeclarations(definition),
    } as StyleRule;

    // Mark as attempted BEFORE inserting so repeated calls bail early even
    // when the insertion ultimately fails (e.g., engines like jsdom that
    // don't support @property reject every @property rule unconditionally).
    // Without this, every render's auto-property scan would re-attempt the
    // same rejected rules and flood the console with warnings.
    registry.injectedProperties.set(cssName, isInferred);

    // A second rule would win on the page.
    const serverRule = findServerProperty(root, cssName);
    if (serverRule && (isInferred || !isInferredRule(serverRule))) return;

    const key = `property:${cssName}`;
    if (isWeak) {
      this.writeSheet(() => {
        this.sheetManager.deleteGlobalRule(registry, key);
      });
    }
    this.writeGlobalRule(registry, [rule], key, root);
  }

  /**
   * Check whether a given @property name was already injected by this injector.
   *
   * The name is a token: `$name` checks `--name`, and `#name` checks
   * `--name-color`.
   */
  isPropertyDefined(
    name: string,
    options?: { root?: Document | ShadowRoot },
  ): boolean {
    flushStyles();
    const root = getDocument(options?.root);
    const registry = this.sheetManager.getRegistry(root);

    const property = getEffectiveDefinition(name, {});

    return !!property && registry.injectedProperties.has(property.cssName);
  }

  /**
   * Inject a CSS @font-face rule.
   *
   * Permanent and global — no dispose or ref-counting.
   * Deduplicates by content hash (family + descriptors).
   */
  fontFace(
    family: string,
    descriptors: FontFaceDescriptors,
    options?: { root?: Document | ShadowRoot },
  ): void {
    const root = getDocument(options?.root);
    const registry = this.sheetManager.getRegistry(root);

    const hash = fontFaceContentHash(family, descriptors);

    if (registry.injectedFontFaces.has(hash)) {
      return;
    }

    const rule: StyleRule = {
      selector: '@font-face',
      declarations: formatFontFaceDeclarations(family, descriptors),
    } as StyleRule;

    this.writeGlobalRule(registry, [rule], `fontface:${hash}`, root, () => {
      registry.injectedFontFaces.add(hash);
    });
  }

  /**
   * Inject a CSS @counter-style rule.
   *
   * Permanent and global — no dispose or ref-counting. The first definition of
   * a name stays. Pass `weak: true` for global `configure()` definitions, which
   * give way to another one, whichever comes first.
   */
  counterStyle(
    name: string,
    descriptors: CounterStyleDescriptors,
    options?: { root?: Document | ShadowRoot; weak?: boolean },
  ): void {
    this.injectNamedRule(
      `counterstyle:${name}`,
      () => ({
        selector: `@counter-style ${name}`,
        declarations: formatCounterStyleDeclarations(descriptors),
      }),
      options,
    );
  }

  /**
   * Inject a CSS @function rule (custom function).
   *
   * Permanent and global — no dispose or ref-counting. The first definition of
   * a function name stays, and `weak` works, as in `counterStyle()`.
   */
  func(
    name: string,
    definition: FunctionDefinition,
    options?: { root?: Document | ShadowRoot; weak?: boolean },
  ): void {
    this.injectNamedRule(
      `function:${parseFunctionName(name)}`,
      () => ({
        selector: formatFunctionPrelude(
          name,
          definition.args,
          definition.returns,
        ),
        declarations: formatFunctionDeclarations(definition),
      }),
      options,
    );
  }

  private injectNamedRule(
    key: string,
    getRule: () => StyleRule,
    options?: { root?: Document | ShadowRoot; weak?: boolean },
  ): void {
    const root = options?.root || document;
    const registry = this.sheetManager.getRegistry(root);
    const isWeak = options?.weak === true;

    const existing = registry.namedRules.get(key);
    if (existing) {
      if (isWeak) return;
      if (!existing.isWeak) {
        // Every render comes here, so only development compares the rules.
        if (isDevEnv()) {
          const { selector, declarations } = getRule();
          if (
            selector !== existing.rule.selector ||
            declarations !== existing.rule.declarations
          ) {
            warnNameConflict(selector, 'first');
          }
        }
        return;
      }
      this.writeSheet(() => {
        this.sheetManager.deleteGlobalRule(registry, key);
      });
    }

    const rule = getRule();
    this.writeGlobalRule(registry, [rule], key, root, () => {
      registry.namedRules.set(key, { rule, isWeak });
    });
  }

  /**
   * Inject keyframes and return object with toString() and dispose()
   *
   * Without a name, the content gives one. Each name has its own rule, also
   * when two have the same steps: what animates a name needs a rule under it.
   *
   * If the same name is provided with different content (collision), a unique
   * name is generated to avoid overwriting the existing keyframes.
   */
  keyframes(
    steps: KeyframesSteps,
    nameOrOptions?:
      | string
      | {
          root?: Document | ShadowRoot;
          name?: string;
        },
  ): KeyframesResult {
    // Parse parameters
    const isStringName = typeof nameOrOptions === 'string';
    const providedName = isStringName ? nameOrOptions : nameOrOptions?.name;
    const root = isStringName ? document : nameOrOptions?.root || document;
    const registry = this.sheetManager.getRegistry(root);

    if (Object.keys(steps).length === 0) {
      return {
        toString: () => '',
        dispose: () => {
          /* noop */
        },
      };
    }

    const content = JSON.stringify(steps);
    const generateName = () =>
      makeKeyframeName(this.namePrefix, hashString(content));
    const requestedName = providedName || generateName();
    const cacheKey = `${requestedName}\u0000${content}`;

    // Check if this exact content is already cached
    const existing = registry.keyframesCache.get(cacheKey);
    if (existing) {
      existing.refCount++;
      return {
        toString: () => existing.name,
        dispose: () => this.disposeKeyframes(cacheKey, registry),
      };
    }

    let actualName = requestedName;
    const existingKey = registry.keyframesNameToContent.get(requestedName);

    if (existingKey && existingKey !== cacheKey) {
      // Name collision: same name, different content
      actualName = `${requestedName}-${generateName()}`;
    } else {
      registry.keyframesNameToContent.set(requestedName, cacheKey);
    }

    // The insertion plus the `@property` scan over the resulting declarations.
    // Returns false when the sheet rejected the rule, so the caller can leave
    // the cache untouched and let a later call retry.
    const applyWrite = (): boolean => {
      const result = this.sheetManager.insertKeyframes(
        registry,
        steps,
        actualName,
        root,
      );
      if (!result) return false;

      const { info, declarations } = result;

      this.inferProperties([{ declarations }], { root });

      const entry = registry.keyframesCache.get(cacheKey);
      if (entry) {
        // Batched path: the entry was reserved up front, fill in the real info.
        entry.info = info;
        entry.pending = undefined;
      } else {
        registry.keyframesCache.set(cacheKey, {
          name: actualName,
          refCount: 1,
          info,
        });
      }

      // Update metrics
      if (registry.metrics) {
        registry.metrics.totalInsertions++;
        registry.metrics.misses++;
      }

      return true;
    };

    if (this.batching) {
      // Reserve the cache entry now so a second keyframes() call with the same
      // content before the flush reuses the name instead of queueing again.
      // `info` is a placeholder until the write lands; `pending` marks that, and
      // disposeKeyframes() cancels rather than deleting a non-existent rule.
      const entry: KeyframesCacheEntry = {
        name: actualName,
        refCount: 1,
        info: EMPTY_KEYFRAMES_INFO,
      };
      registry.keyframesCache.set(cacheKey, entry);

      entry.pending = enqueueStyleWrite(() => {
        if (applyWrite()) return;
        // Rejected: drop the reservation so a later call can retry, mirroring
        // the unbatched path which never caches a failed insertion.
        if (registry.keyframesCache.get(cacheKey) === entry) {
          registry.keyframesCache.delete(cacheKey);
        }
      });

      return {
        toString: () => actualName,
        dispose: () => this.disposeKeyframes(cacheKey, registry),
      };
    }

    if (!applyWrite()) {
      return {
        toString: () => '',
        dispose: () => {
          /* noop */
        },
      };
    }

    return {
      toString: () => actualName,
      dispose: () => this.disposeKeyframes(cacheKey, registry),
    };
  }

  /**
   * Dispose keyframes
   */
  private disposeKeyframes(cacheKey: string, registry: RootRegistry): void {
    const entry = registry.keyframesCache.get(cacheKey);
    if (!entry) return;

    entry.refCount--;
    if (entry.refCount <= 0) {
      // Queued but not yet written: cancel the write instead of deleting a rule
      // that was never inserted.
      if (entry.pending && !entry.pending.done) {
        entry.pending.cancelled = true;
      } else {
        // Dispose immediately - keyframes are global and safe to clean up right away
        this.sheetManager.deleteKeyframes(registry, entry.info);
      }
      registry.keyframesCache.delete(cacheKey);

      // The name is free again, unless other keyframes had it first
      if (registry.keyframesNameToContent.get(entry.name) === cacheKey) {
        registry.keyframesNameToContent.delete(entry.name);
      }

      // Update metrics
      if (registry.metrics) {
        registry.metrics.totalUnused++;
        registry.metrics.stylesCleanedUp++;
      }
    }
  }

  // =========================================================================
  // GC: touch-count-driven garbage collection with DOM safety guard
  // =========================================================================

  /**
   * Count a render, and schedule a collection pass every `touchInterval` of
   * them. Nothing else: what a class is worth keeping is decided by the sweep's
   * own DOM scan, so rendering does not track usage at all.
   */
  touch(options?: { root?: Document | ShadowRoot }): void {
    if (typeof document === 'undefined') return;
    if (!this.config.gc) return;

    const registry = this.sheetManager.getRegistry(options?.root || document);

    if (++registry.touchCount >= (this.config.gc.touchInterval ?? 1000)) {
      registry.touchCount = 0;
      this.scheduleGC();
    }
  }

  /**
   * Schedule a GC in idle time. Runs GC on all active roots, and avoids
   * double-scheduling.
   *
   * Idle only. Without `requestIdleCallback` nothing is collected
   * automatically: running the sweep inline here would put it inside the render
   * that touched the class, and collection is never urgent enough for that.
   */
  private scheduleGC(): void {
    if (this.cancelPendingGC) return;

    const runGC = () => {
      this.cancelPendingGC = null;
      for (const root of this.sheetManager.getActiveRoots()) {
        this.gc({ root });
      }
    };

    if (typeof requestIdleCallback !== 'undefined') {
      const handle = requestIdleCallback(() => runGC());
      this.cancelPendingGC = () => cancelIdleCallback(handle);
    }
  }

  /**
   * The one definition of "unused": this injector owns the class's rules, no
   * element in `root` carries it, and nobody pinned it. `gc()`, `getMetrics()`
   * and `tastyDebug` all read it from here, so they never disagree.
   *
   * Everything the injector holds falls into one of five bands, and only the
   * last of them is ever deleted:
   *
   * 1. rendered — some element carries the class right now
   * 2. not ours — queued for a batched write, pre-allocated, or server-rendered
   * 3. hot — nothing carries it, but that was noticed less than `grace` ago
   * 4. cached — cold, but within `capacity` when ordered by when it went cold
   * 5. the rest
   *
   * This returns bands 4 and 5 together, most recently cold first; `gc()` draws
   * the capacity line through them. Band 3 is what makes collection safe
   * without a commit signal: a render can resolve a class and commit it a
   * little later, and during that gap nothing on the page carries it.
   */
  private collectUnused(
    registry: RootRegistry,
    root: Document | ShadowRoot,
  ): string[] {
    const now = Date.now();
    const grace = this.config.gc?.grace ?? DEFAULT_GC_GRACE;

    // Scan the DOM for live classes (classList handles SVG elements too)
    const liveClasses = new Set<string>();
    for (const el of root.querySelectorAll('[class]')) {
      for (const token of el.classList) {
        if (this.classRegex.test(token)) liveClasses.add(token);
      }
    }

    const unused: string[] = [];

    for (const [className, ruleInfo] of registry.rules) {
      // Band 2: a negative sheet index marks a rule this injector does not own
      // — server rendered (hydrated), pre-allocated, or still queued.
      if (ruleInfo.sheetIndex < 0) continue;

      // Band 1.
      if (liveClasses.has(className)) {
        registry.unusedSince.delete(className);
        continue;
      }

      // Someone still holds the dispose handle `inject()` returned.
      if ((registry.pinCounts.get(className) ?? 0) > 0) continue;

      // Band 3. The clock starts at the sighting, not at whatever moment the
      // element actually left — nothing was watching for that — so every class
      // gets the same full window however long ago it went.
      let since = registry.unusedSince.get(className);
      if (since === undefined) {
        since = now;
        registry.unusedSince.set(className, now);
      }
      if (now - since < grace) continue;

      unused.push(className);
    }

    // Most recently cold first, so `gc()` can keep that many and drop the tail.
    unused.sort(
      (a, b) =>
        (registry.unusedSince.get(b) ?? 0) - (registry.unusedSince.get(a) ?? 0),
    );

    return unused;
  }

  /**
   * Class names this injector holds CSS for that nothing renders and nobody
   * pinned — exactly what `gc({ force: true })` would delete. Unordered.
   */
  getUnusedClasses(options?: { root?: Document | ShadowRoot }): string[] {
    flushStyles();
    if (typeof document === 'undefined') return [];

    const root = options?.root || document;
    const registry = this.sheetManager.getRegistry(root);

    return this.collectUnused(registry, root);
  }

  /**
   * Synchronous garbage collection.
   *
   * 1. Quick upper-bound check: skip if the registry is smaller than capacity.
   * 2. Scans the DOM for live tasty classNames — the DOM, not a ref count, is
   *    what says a class rendered by a component is still in use.
   * 3. With `force: true`: deletes every unused class.
   *    Without `force`: keeps the `capacity` classes that went out of use last.
   *
   * @returns Number of styles evicted.
   */
  gc(options?: GCOptions): number {
    // Pending writes still carry PENDING sentinels in `registry.rules`; sweeping
    // those would corrupt sheet indices, so land every write first.
    flushStyles();
    if (typeof document === 'undefined') return 0;

    // Cancel any pending scheduled GC to prevent double runs
    this.cancelPendingGC?.();
    this.cancelPendingGC = null;

    const root = options?.root || document;
    const force = options?.force;
    const registry = this.sheetManager.getRegistry(root);
    const capacity = this.config.gc?.capacity ?? 1000;

    // Quick upper-bound check: not even every class being unused would exceed
    // capacity, so skip the DOM scan.
    if (!force && registry.rules.size <= capacity) return 0;

    const unused = this.collectUnused(registry, root);

    let doomed: string[];

    if (force) {
      // Bands 4 and 5. Band 3 is spared even here: an explicit cleanup is still
      // no reason to take rules from a render that has not committed yet.
      doomed = unused;
    } else if (unused.length > capacity) {
      // Band 4 is the `capacity` classes that went cold most recently; band 5
      // is everything behind them, and only band 5 goes.
      doomed = unused.slice(capacity);
    } else {
      return 0;
    }

    if (doomed.length === 0) return 0;

    const deleted = this.sheetManager.deleteClasses(registry, doomed);
    if (deleted > 0) this.evictions++;
    return deleted;
  }

  /**
   * Destroy all resources for a root
   */
  destroy(root?: Document | ShadowRoot): void {
    flushStyles();
    const targetRoot = root || document;
    this.sheetManager.cleanup(targetRoot);
    this.evictions++;
    if (targetRoot === document) this.page = {};

    // Clear pending GC when no active roots remain
    if (this.cancelPendingGC && !this.sheetManager.hasActiveRoots()) {
      this.cancelPendingGC();
      this.cancelPendingGC = null;
    }
  }
}

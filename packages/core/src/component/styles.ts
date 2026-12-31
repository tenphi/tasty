/** The styles of a component: its variants, what an instance adds, and the class names. */

import { computeStylesWith } from '../compute-styles';
import type { InlineStylesResult } from '../compute-styles';
import { getGlobalInjector } from '../config';
import { touch } from '../injector';
import type { StyleInjector } from '../injector';
import type { RequestScope } from '../rsc-cache';
import type { Styles } from '../styles/types';
import { isSelector } from '../utils/is-selector';
import { hasOverrides, mergeStyles } from '../utils/merge-styles';
import { isStateMap } from '../utils/read-state-map';
import { hasDefaultState } from '../utils/state-map';
import type { Props } from './types';

/**
 * Splits the base styles into those that go under a variant and those that go
 * over it.
 *
 * A state map without a default goes over the variant, so it survives a map in
 * the variant that replaces. The same in the sub-elements that both have.
 */
function splitByVariant(
  base: Props,
  variant: Props,
): [under: Props, over: Props] {
  // Not `{ ...base }`, which forgets what the base removes below it.
  const under: Props = mergeStyles(base as Styles);
  const over: Props = {};

  for (const key of Object.keys(base)) {
    const value = base[key];
    // Not the rules of `@keyframes`, which have names and no states.
    if (!isStateMap(value) || key[0] === '@') continue;

    if (isSelector(key)) {
      const other = variant[key];
      if (isStateMap(other)) {
        [under[key], over[key]] = splitByVariant(value, other);
      }
    } else if (!hasDefaultState(value)) {
      over[key] = value;
      delete under[key];
    }
  }
  return [under, over];
}

/** Without a `default` variant, `default` is the base styles. */
function buildVariantStylesMap(
  defaultStyles: Styles | undefined,
  variants: Record<string, Styles>,
): Record<string, Styles | undefined> {
  const variantStylesMap: Record<string, Styles | undefined> = {
    default: defaultStyles,
  };
  for (const [variant, variantStyles] of Object.entries(variants)) {
    const [under, over] = splitByVariant(
      defaultStyles ?? {},
      variantStyles ?? {},
    );
    variantStylesMap[variant] = mergeStyles(
      under as Styles,
      variantStyles,
      over as Styles,
    );
  }
  return variantStylesMap;
}

/**
 * Returns the function that finds the styles of a variant. Each variant is
 * merged once, here. When the instance names none, or one that doesn't exist, it
 * is the one of the `variant` option, and then `default`.
 */
export function createVariants(
  styles: Styles | undefined,
  variants: Record<string, Styles> | undefined,
  variantOption: string | undefined,
): (variant: string | undefined) => Styles | undefined {
  if (!variants) return () => styles;

  const stylesOf = buildVariantStylesMap(styles, variants);
  const fallback = stylesOf[variantOption ?? 'default'] ?? stylesOf.default;
  return (variant) =>
    variant && variant in stylesOf ? stylesOf[variant] : fallback;
}

interface MergedStylesEntry {
  /** The styles the passed-in object was merged over. */
  base: Styles | undefined;
  styles: Styles;
  /** What `computeStylesWith()` returned for `styles` (client only). */
  result?: InlineStylesResult;
}

/**
 * Merges keyed by the passed-in styles object, held weakly so a per-render
 * object is not kept alive.
 */
export type MergedStylesCache = WeakMap<object, MergedStylesEntry>;

/**
 * `mergeStyles(base, extra)`, reusing the previous result while `extra` and
 * `base` are the same objects — a wrapper's defaults, a module-level constant
 * or a memoized object. The merged object then stays the same too, which lets
 * the class names computed for it be cached. Styles are treated as immutable: a
 * framework whose objects change in place passes a copy.
 */
export function getMergedStyles(
  cache: MergedStylesCache,
  base: Styles | undefined,
  extra: Styles,
): MergedStylesEntry {
  let entry = cache.get(extra);
  if (!entry || entry.base !== base) {
    entry = { base, styles: mergeStyles(base, extra) };
    cache.set(extra, entry);
  }
  return entry;
}

const STABLE_STYLES = { stableStyles: true };

/**
 * Returns the function that gives an element its class names: for the styles of
 * its variant, those of the instance, and its style props.
 *
 * In the browser it keeps the class names of the component, so a re-render skips
 * the pipeline:
 * - for the styles of each variant;
 * - for instance styles that stay the same object between renders — an
 *   extension's defaults, a module-level constant, a memoized object.
 *
 * Both are dropped when the injector is replaced or destroyed, and when it finds
 * a class that is out of use, since a cached name can lose its CSS then.
 *
 * On a server it keeps nothing: every request must collect or output its CSS.
 */
export function createClassNames(
  scope: RequestScope,
): (
  base: Styles | undefined,
  own: Styles | null | undefined,
  props: Styles | undefined,
) => InlineStylesResult {
  let results = new Map<Styles | undefined, InlineStylesResult>();
  let merged: MergedStylesCache = new WeakMap();
  let cacheInjector: StyleInjector | undefined;
  let cacheEvictions = 0;

  return (base, own, props) => {
    const useCache = typeof document !== 'undefined';

    if (useCache) {
      const injector = getGlobalInjector();
      if (injector !== cacheInjector || injector.evictions !== cacheEvictions) {
        results = new Map();
        merged = new WeakMap();
        cacheInjector = injector;
        cacheEvictions = injector.evictions;
      }
    }

    let styles = base;
    let result: InlineStylesResult | undefined;
    let entry: MergedStylesEntry | undefined;

    if (props) {
      // Style props are fresh values every render; nothing to reuse.
      styles = mergeStyles(base, own, props);
    } else if (own && hasOverrides(own)) {
      if (useCache) {
        entry = getMergedStyles(merged, base, own);
        styles = entry.styles;
        result = entry.result;
      } else {
        styles = mergeStyles(base, own);
      }
    } else if (useCache) {
      result = results.get(base);
    }

    if (result) {
      touch();
      return result;
    }

    // The keys of the chunks are worth keeping only for a styles object that
    // comes again. That is the one of the component, and only on a server: in
    // the browser, the cache above answers every render after the first.
    result = computeStylesWith(
      styles,
      !useCache && styles === base ? STABLE_STYLES : undefined,
      scope,
    );
    if (entry) entry.result = result;
    else if (useCache && styles === base) results.set(base, result);

    return result;
  };
}

import { getGlobalInjector, markStylesGenerated } from '../config';
import { getGlobalKeyframes } from '../config-resources';
import { injectAtRules } from '../injector/at-rules';
import type { KeyframesSteps } from '../injector/types';
import { resolveSelectorKeyframes } from '../keyframes';
import { renderStyles } from '../pipeline';
import type { StyleResult } from '../pipeline';
import {
  getStyleTarget,
  pushRSCAtRule,
  pushRSCCSS,
  rscAtRules,
  rscHashedKeyframes,
  rscPropertyTypes,
} from '../rsc-cache';
import type { RequestScope } from '../rsc-cache';
import { collectAtRules, collectUsedKeyframes } from '../ssr/collect-at-rules';
import { formatGlobalRules } from '../ssr/format-global-rules';
import { getAnimatedRules } from '../ssr/format-keyframes';
import type { Styles } from '../styles/types';
import { createClientState } from '../utils/client-state';
import { hashString } from '../utils/hash';
import { resolveRecipes } from '../utils/resolve-recipes';
import { warnOnceInDevBuild } from '../utils/warnings';

export interface GlobalStylesOptions {
  /**
   * Stable identifier for update tracking (client-only). When provided,
   * changing the styles will dispose the previous injection and inject the
   * new one. Without an id, the selector is used as the slot key.
   * In RSC mode, renders are single-pass so update tracking does not apply.
   */
  id?: string;
  /** Shadow root or document to inject into (client only). */
  root?: Document | ShadowRoot;
}

interface ClientGlobalEntry {
  stylesKey: string;
  dispose: () => void;
}

const getClientGlobalSlots = /* @__PURE__ */ createClientState(
  () => new Map<string, ClientGlobalEntry>(),
);

const noop = () => {
  /* nothing to dispose */
};

/**
 * `useGlobalStyles()` without a framework: writes the styles of a selector to
 * the collector of a server render, to the inline cache or to the page.
 *
 * @param scope - The request that renders now
 */
export function emitGlobalStyles(
  selector: string,
  styles?: Styles,
  options?: GlobalStylesOptions,
  scope?: RequestScope,
): void {
  if (!styles) return;

  if (!selector) {
    warnOnceInDevBuild(
      'global-styles-selector',
      'useGlobalStyles: selector is required and cannot be empty. ' +
        'Styles will not be injected.',
    );
    return;
  }

  const target = getStyleTarget(scope);

  // Resolve the client slot once — both the fast path below and the injection
  // at the end need it.
  const slots =
    target.mode === 'client'
      ? getClientGlobalSlots(options?.root ?? document)
      : null;
  const slotKey = options?.id ?? selector;
  const stylesKey = slots ? JSON.stringify(styles) : '';
  const existing = slots?.get(slotKey);

  // Client fast path: skip resolveRecipes/renderStyles if styles haven't changed
  if (existing && existing.stylesKey === stylesKey) return;

  const resolvedStyles = resolveRecipes(styles);

  // First, as for a class. They also apply without a rule for the selector.
  if (target.mode === 'ssr') {
    collectAtRules(target.collector, resolvedStyles);
    target.collector.collectInternals({ defer: true });
  } else if (target.mode === 'rsc') {
    for (const style of rscAtRules(target.cache, resolvedStyles)) {
      pushRSCAtRule(target.cache, style);
    }
  } else {
    injectAtRules(getGlobalInjector(), resolvedStyles, options);
  }

  const rendered = renderStyles(resolvedStyles, selector) as StyleResult[];

  if (rendered.length === 0) {
    // An update that renders no CSS must still clear the slot's previous
    // injection, otherwise the stale rules keep applying to the selector.
    if (slots) {
      existing?.dispose();
      slots.set(slotKey, { stylesKey, dispose: noop });
    }
    return;
  }

  // Animated rules name keyframes that have to exist: emit them under the
  // resolved names the class path uses, and point the rules at those names.
  const { rules: styleResults, keyframes } = resolveSelectorKeyframes(
    resolvedStyles,
    rendered,
    getGlobalKeyframes(),
  );
  const animatedRules = getAnimatedRules(keyframes.values(), [styleResults]);
  const css = formatGlobalRules(styleResults);
  // A slot key (explicit `id`) replaces, matching client update tracking;
  // content-hashed keys only dedup.
  const key = `global:${options?.id || `${selector}:${hashString(css)}`}`;

  if (target.mode === 'ssr') {
    target.collector.collectInternals();

    collectUsedKeyframes(target.collector, keyframes);

    if (css) {
      target.collector.collectGlobalStyles(key, css, options?.id != null);
    }

    for (const rules of [styleResults, ...animatedRules]) {
      target.collector.collectPropertyTypes(rules);
    }
    return;
  }

  if (target.mode === 'rsc') {
    for (const [name, steps] of keyframes) {
      target.cache.queue.push(rscHashedKeyframes(target.cache, name, steps));
    }

    if (css) pushRSCCSS(target.cache, key, css, options?.id != null);

    for (const rules of [styleResults, ...animatedRules]) {
      for (const type of rscPropertyTypes(target.cache, rules) ?? []) {
        pushRSCAtRule(target.cache, type);
      }
    }
    return;
  }

  // Client path
  if (slots) {
    // Keyframes are referenced before the previous injection is released, so
    // ones that survive the update are not deleted and re-inserted.
    const releaseKeyframes = holdKeyframes(keyframes, options?.root);

    existing?.dispose();

    const injector = getGlobalInjector();
    markStylesGenerated();
    const deleteServerCSS = injector.takeServerCSS(key, css, options?.root);
    // What injectGlobal() does with the rules that it writes.
    if (deleteServerCSS) animatedRules.unshift(styleResults);
    const dispose =
      deleteServerCSS ?? injector.injectGlobal(styleResults, options).dispose;
    for (const rules of animatedRules) {
      injector.inferProperties(rules, options);
    }
    slots.set(slotKey, {
      stylesKey,
      dispose: () => {
        dispose();
        releaseKeyframes();
      },
    });
  }
}

/**
 * Take a reference on each keyframes rule under its resolved name, which the
 * rules were rewritten to. Shares the entries the class path holds, so neither
 * side deletes a rule the other still animates.
 */
function holdKeyframes(
  keyframes: Map<string, KeyframesSteps>,
  root?: Document | ShadowRoot,
): () => void {
  if (keyframes.size === 0) return noop;

  const injector = getGlobalInjector();
  // The first type of a property wins, and keyframes can bring one.
  markStylesGenerated();

  const disposers = [...keyframes].map(
    ([name, steps]) => injector.keyframes(steps, { name, root }).dispose,
  );

  return () => {
    for (const dispose of disposers) dispose();
  };
}

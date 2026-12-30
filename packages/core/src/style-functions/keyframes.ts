import { getGlobalInjector, getNamePrefix } from '../config';
import { keyframes } from '../injector';
import { replaceServerCSS, takeServerCSS } from '../injector/server-sheets';
import type { KeyframesSteps } from '../injector/types';
import { getStyleTarget, rscHashedKeyframes, rscKeyframes } from '../rsc-cache';
import type { RequestScope, StyleTarget } from '../rsc-cache';
import { collectUsedKeyframes } from '../ssr/collect-at-rules';
import { formatKeyframesCSS } from '../ssr/format-keyframes';
import { createClientState } from '../utils/client-state';
import { hashString } from '../utils/hash';
import { makeKeyframeName } from '../utils/name-prefix';
import { warnNameConflict } from '../utils/warnings';

import { runFactory } from './run-factory';

export interface KeyframesOptions {
  name?: string;
  root?: Document | ShadowRoot;
}

interface NamedSlotEntry {
  cacheKey: string;
  dispose: () => void;
}

interface ClientKeyframesState {
  /** cacheKey (name + serialized steps) -> name of the injected rule */
  contentToName: Map<string, string>;
  /** provided name -> the single injection that slot currently owns */
  namedSlots: Map<string, NamedSlotEntry>;
}

const getClientState = /* @__PURE__ */ createClientState(
  'keyframes',
  (): ClientKeyframesState => ({
    contentToName: new Map(),
    namedSlots: new Map(),
  }),
);

/**
 * `useKeyframes()` without a framework: writes the keyframes to the collector
 * of a server render, to the inline cache or to the page, and returns their
 * name.
 *
 * @param scope - The request that renders now
 */
export function emitKeyframes(
  stepsOrFactory: KeyframesSteps | (() => KeyframesSteps),
  depsOrOptions?: readonly unknown[] | KeyframesOptions,
  options?: KeyframesOptions,
  scope?: RequestScope,
): string {
  const target = getStyleTarget(scope);

  if (typeof stepsOrFactory !== 'function') {
    return writeKeyframes(
      target,
      stepsOrFactory,
      depsOrOptions as KeyframesOptions | undefined,
    );
  }

  const deps = Array.isArray(depsOrOptions) ? depsOrOptions : undefined;
  const providedName = options?.name;
  if (!deps || !providedName) {
    return writeKeyframes(target, stepsOrFactory(), options);
  }

  return runFactory(target, options.root, `kf:${providedName}`, deps, () =>
    writeKeyframes(target, stepsOrFactory(), options),
  );
}

function writeKeyframes(
  target: StyleTarget,
  steps: KeyframesSteps,
  options?: KeyframesOptions,
): string {
  if (!steps || Object.keys(steps).length === 0) {
    return '';
  }

  // From the content: the server and the browser call the style functions in
  // another order, and a page can have several collectors.
  const providedName = options?.name;
  const content = JSON.stringify(steps);
  const requestedName =
    providedName || makeKeyframeName(getNamePrefix(), hashString(content));

  if (target.mode === 'ssr') {
    collectUsedKeyframes(target.collector, [[requestedName, steps]]);
    target.collector.collectInternals({ defer: true });
    return requestedName;
  }

  if (target.mode === 'rsc') {
    const { namedKeyframes, queue } = target.cache;
    if (providedName) {
      const style = rscKeyframes(target.cache, providedName, steps);
      const last = namedKeyframes.get(providedName);

      // The last one applies, as with a collector: it has to come last.
      if (last !== style.css) {
        if (last !== undefined) warnNameConflict(style.css, 'last');
        namedKeyframes.set(providedName, style.css);
        queue.push(style);
      }
    } else {
      queue.push(rscHashedKeyframes(target.cache, requestedName, steps));
    }
    return requestedName;
  }

  const cacheKey = `${requestedName}:${content}`;
  const state = getClientState(options?.root ?? document);

  const cachedName = state.contentToName.get(cacheKey);
  if (cachedName) {
    return cachedName;
  }

  // A named slot owns exactly one injection. When its content changes, drop the
  // previous one first: disposing frees the name so the new steps can reclaim
  // it, and it keeps old @keyframes rules from piling up in the sheet.
  if (providedName) {
    const slot = state.namedSlots.get(providedName);

    if (slot && slot.cacheKey !== cacheKey) {
      slot.dispose();
      // Forget the stale content too, so any other call site still passing the
      // old steps re-injects instead of pointing at a removed rule.
      state.contentToName.delete(slot.cacheKey);
      state.namedSlots.delete(providedName);
    }

    // The injector leaves a rule of the server on the page, where it can win.
    const css = formatKeyframesCSS(providedName, steps);
    const page = getGlobalInjector()._sheetManager;
    if (!takeServerCSS(page, providedName, css, css, options?.root)) {
      replaceServerCSS(page, providedName, '', options?.root);
    }
  }

  const result = keyframes(steps, {
    name: requestedName,
    root: options?.root,
  });

  const name = result.toString();
  state.contentToName.set(cacheKey, name);

  if (providedName) {
    state.namedSlots.set(providedName, {
      cacheKey,
      dispose: result.dispose,
    });
  }

  return name;
}

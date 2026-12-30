import { getGlobalInjector, getNamePrefix } from '../config';
import { formatCounterStyleRule } from '../counter-style';
import type { CounterStyleDescriptors } from '../injector/types';
import {
  getStyleTarget,
  pushRSCAtRule,
  queueAtRule,
  rscNamedRule,
} from '../rsc-cache';
import type { RequestScope } from '../rsc-cache';
import { hashString } from '../utils/hash';
import { makeCounterStyleName } from '../utils/name-prefix';

export interface CounterStyleOptions {
  name?: string;
  root?: Document | ShadowRoot;
}

/**
 * `useCounterStyle()` without a framework: writes the `@counter-style` rule to
 * the collector of a server render, to the inline cache or to the page, and
 * returns its name.
 *
 * @param scope - The request that renders now
 */
export function emitCounterStyle(
  descriptors: CounterStyleDescriptors,
  options?: CounterStyleOptions,
  scope?: RequestScope,
): string {
  if (!descriptors || !descriptors.system) {
    return '';
  }

  // From the content, for the same reason as the names of keyframes.
  const content = JSON.stringify(descriptors);
  const name =
    options?.name || makeCounterStyleName(getNamePrefix(), hashString(content));

  const target = getStyleTarget(scope);

  if (target.mode === 'ssr') {
    target.collector.collectCounterStyle(
      name,
      formatCounterStyleRule(name, descriptors),
    );
    target.collector.collectInternals({ defer: true });
  } else if (target.mode === 'rsc') {
    if (options?.name) {
      const key = `__counter-style:${name}`;
      const css = formatCounterStyleRule(name, descriptors);
      pushRSCAtRule(target.cache, rscNamedRule(target.cache, key, css));
    } else {
      queueAtRule(
        target.cache,
        `__counter-style:${name}`,
        () => formatCounterStyleRule(name, descriptors),
        true,
      );
    }
  } else {
    getGlobalInjector().counterStyle(name, descriptors, {
      root: options?.root,
    });
  }

  return name;
}

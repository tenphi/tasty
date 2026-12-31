import { getGlobalInjector } from '../config';
import { resolveProperty } from '../config-resources';
import type { PropertyOptions } from '../injector/types';
import { getStyleTarget, pushRSCAtRule, rscProperty } from '../rsc-cache';
import type { RequestScope } from '../rsc-cache';
import { formatPropertyRule } from '../ssr/format-property';

/**
 * `useProperty()` without a framework: writes the `@property` rule to the
 * collector of a server render, to the inline cache or to the page.
 *
 * @param scope - The request that renders now
 */
export function emitProperty(
  name: string,
  options?: PropertyOptions,
  scope?: RequestScope,
): void {
  const target = getStyleTarget(scope);

  if (target.mode === 'client') {
    getGlobalInjector().property(name, options);
    return;
  }

  const property = resolveProperty(name, options ?? {});
  if (!property) return;

  const css = formatPropertyRule(property.cssName, property.definition);
  if (target.mode === 'ssr') {
    target.collector.collectProperty(property.cssName, css);
    target.collector.collectInternals({ defer: true });
  } else {
    pushRSCAtRule(
      target.cache,
      rscProperty(target.cache, property.cssName, css),
    );
  }
}

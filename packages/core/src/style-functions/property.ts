import { getGlobalInjector } from '../config';
import type { PropertyOptions } from '../injector/types';
import { getStyleTarget, pushRSCCSS } from '../rsc-cache';
import type { GetInlineCache } from '../rsc-cache';
import { formatPropertyCSS } from '../ssr/format-property';
import { warnOnceInDevBuild } from '../utils/warnings';

/**
 * `useProperty()` without a framework: writes the `@property` rule to the
 * collector of a server render, to the inline cache or to the page.
 *
 * @param getInlineCache - Returns the cache of the current request
 */
export function emitProperty(
  name: string,
  options?: PropertyOptions,
  getInlineCache?: GetInlineCache,
): void {
  if (!name) {
    warnOnceInDevBuild(
      'property-name',
      'useProperty: property name is required',
    );
    return;
  }

  const target = getStyleTarget(getInlineCache);

  if (target.mode === 'ssr') {
    target.collector.collectInternals();

    const css = formatPropertyCSS(name, {
      syntax: options?.syntax,
      inherits: options?.inherits,
      initialValue: options?.initialValue,
    });
    if (css) {
      target.collector.collectProperty(name, css);
    }
    return;
  }

  if (target.mode === 'rsc') {
    const css = formatPropertyCSS(name, {
      syntax: options?.syntax,
      inherits: options?.inherits,
      initialValue: options?.initialValue,
    });
    if (css) {
      pushRSCCSS(target.cache, `__prop:${name}`, css);
    }
    return;
  }

  const injector = getGlobalInjector();

  if (injector.isPropertyDefined(name, { root: options?.root })) {
    return;
  }

  injector.property(name, {
    syntax: options?.syntax,
    inherits: options?.inherits,
    initialValue: options?.initialValue,
    root: options?.root,
  });
}

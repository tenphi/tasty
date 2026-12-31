import { forEachAtRule } from '../ssr/format-at-rules';
import type { Styles } from '../styles/types';

import type { StyleInjector } from './injector';

/**
 * Writes the at-rules that `styles` define, `@keyframes` aside: those have
 * owners, and go when the last one does. Call it before the styles are
 * rendered, as {@link forEachAtRule}.
 *
 * @param options - `weak` is for the rules of `configure()`, which give way to
 *   another one with their name
 */
export function injectAtRules(
  injector: StyleInjector,
  styles: Styles,
  options?: { root?: Document | ShadowRoot; weak?: boolean },
): void {
  forEachAtRule(styles, (kind, name, value) => {
    if (kind === 'property') {
      injector.property(name, { ...value, root: options?.root });
    } else if (kind === 'font-face') {
      injector.fontFace(name, value, options);
    } else if (kind === 'counter-style') {
      injector.counterStyle(name, value, options);
    } else {
      injector.func(name, value, options);
    }
  });
}

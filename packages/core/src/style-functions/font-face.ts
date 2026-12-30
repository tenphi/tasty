import { getGlobalInjector } from '../config';
import { fontFaceContentHash, formatFontFaceRule } from '../font-face';
import type { FontFaceDescriptors, FontFaceInput } from '../injector/types';
import { getStyleTarget, queueAtRule } from '../rsc-cache';
import type { RequestScope } from '../rsc-cache';

export interface FontFaceOptions {
  /** Shadow root or document: the rule goes to its document. */
  root?: Document | ShadowRoot;
}

/**
 * `useFontFace()` without a framework: writes the `@font-face` rules to the
 * collector of a server render, to the inline cache or to the page.
 *
 * @param scope - The request that renders now
 */
export function emitFontFace(
  family: string,
  input: FontFaceInput,
  options?: FontFaceOptions,
  scope?: RequestScope,
): void {
  if (!family) return;

  const descriptors: FontFaceDescriptors[] = Array.isArray(input)
    ? input
    : [input];

  const target = getStyleTarget(scope);

  if (target.mode === 'ssr') {
    for (const desc of descriptors) {
      const hash = fontFaceContentHash(family, desc);
      const css = formatFontFaceRule(family, desc);
      target.collector.collectFontFace(hash, css);
    }
    target.collector.collectInternals({ defer: true });
    return;
  }

  if (target.mode === 'rsc') {
    for (const desc of descriptors) {
      queueAtRule(
        target.cache,
        `__font-face:${fontFaceContentHash(family, desc)}`,
        () => formatFontFaceRule(family, desc),
      );
    }
    return;
  }

  const injector = getGlobalInjector();
  for (const desc of descriptors) {
    injector.fontFace(family, desc, { root: options?.root });
  }
}

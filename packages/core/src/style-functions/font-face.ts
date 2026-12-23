import { getGlobalInjector } from '../config';
import { fontFaceContentHash, formatFontFaceRule } from '../font-face';
import type { FontFaceDescriptors, FontFaceInput } from '../injector/types';
import { getStyleTarget, pushRSCCSS } from '../rsc-cache';
import type { GetInlineCache } from '../rsc-cache';

export interface FontFaceOptions {
  root?: Document | ShadowRoot;
}

/**
 * `useFontFace()` without a framework: writes the `@font-face` rules to the
 * collector of a server render, to the inline cache or to the page.
 *
 * @param getInlineCache - Returns the cache of the current request
 */
export function emitFontFace(
  family: string,
  input: FontFaceInput,
  options?: FontFaceOptions,
  getInlineCache?: GetInlineCache,
): void {
  if (!family) return;

  const descriptors: FontFaceDescriptors[] = Array.isArray(input)
    ? input
    : [input];

  const target = getStyleTarget(getInlineCache);

  if (target.mode === 'ssr') {
    for (const desc of descriptors) {
      const hash = fontFaceContentHash(family, desc);
      const css = formatFontFaceRule(family, desc);
      target.collector.collectFontFace(hash, css);
    }
    return;
  }

  if (target.mode === 'rsc') {
    for (const desc of descriptors) {
      const hash = fontFaceContentHash(family, desc);
      const css = formatFontFaceRule(family, desc);
      pushRSCCSS(target.cache, `__ff:${hash}`, css);
    }
    return;
  }

  const injector = getGlobalInjector();
  for (const desc of descriptors) {
    injector.fontFace(family, desc, { root: options?.root });
  }
}

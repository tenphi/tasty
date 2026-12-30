import type { FontFaceDescriptors } from '../injector/types';

import { fontFaceContentHash, formatFontFaceRule } from './index';

describe('Font Face Utilities', () => {
  describe('formatFontFaceRule', () => {
    it('should format a basic @font-face rule', () => {
      const desc: FontFaceDescriptors = {
        src: 'url("/fonts/brand.woff2") format("woff2")',
      };
      const css = formatFontFaceRule('Brand Sans', desc);
      expect(css).toContain('@font-face');
      expect(css).toContain('font-family: "Brand Sans"');
      expect(css).toContain('src: url("/fonts/brand.woff2") format("woff2")');
    });

    it('should include all specified descriptors', () => {
      const desc: FontFaceDescriptors = {
        src: 'url("/fonts/brand.woff2") format("woff2")',
        fontWeight: '400 700',
        fontStyle: 'normal',
        fontDisplay: 'swap',
        unicodeRange: 'U+0000-00FF',
      };
      const css = formatFontFaceRule('Brand Sans', desc);
      expect(css).toContain('font-weight: 400 700');
      expect(css).toContain('font-style: normal');
      expect(css).toContain('font-display: swap');
      expect(css).toContain('unicode-range: U+0000-00FF');
    });

    it('should omit undefined descriptors', () => {
      const desc: FontFaceDescriptors = {
        src: 'url("/fonts/brand.woff2") format("woff2")',
        fontWeight: 400,
      };
      const css = formatFontFaceRule('Brand Sans', desc);
      expect(css).not.toContain('font-style');
      expect(css).not.toContain('font-display');
      expect(css).not.toContain('unicode-range');
    });

    it('leaves out a descriptor that breaks the CSS after it', () => {
      expect(
        formatFontFaceRule('Brand Sans', {
          src: 'url("/fonts/brand.woff2)',
          fontWeight: 400,
        }),
      ).toBe('@font-face { font-family: "Brand Sans"; font-weight: 400; }');
    });
  });

  describe('fontFaceContentHash', () => {
    it('should produce same hash for same content', () => {
      const desc: FontFaceDescriptors = {
        src: 'url("/fonts/brand.woff2") format("woff2")',
        fontWeight: 400,
      };
      const hash1 = fontFaceContentHash('Brand Sans', desc);
      const hash2 = fontFaceContentHash('Brand Sans', desc);
      expect(hash1).toBe(hash2);
    });

    it('should produce different hashes for different content', () => {
      const desc1: FontFaceDescriptors = {
        src: 'url("/fonts/regular.woff2") format("woff2")',
        fontWeight: 400,
      };
      const desc2: FontFaceDescriptors = {
        src: 'url("/fonts/bold.woff2") format("woff2")',
        fontWeight: 700,
      };
      const hash1 = fontFaceContentHash('Brand Sans', desc1);
      const hash2 = fontFaceContentHash('Brand Sans', desc2);
      expect(hash1).not.toBe(hash2);
    });

    it('should produce different hashes for different families', () => {
      const desc: FontFaceDescriptors = {
        src: 'url("/fonts/font.woff2") format("woff2")',
      };
      const hash1 = fontFaceContentHash('Font A', desc);
      const hash2 = fontFaceContentHash('Font B', desc);
      expect(hash1).not.toBe(hash2);
    });
  });
});

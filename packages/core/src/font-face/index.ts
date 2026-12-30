/**
 * Font Face Utilities
 *
 * Utilities for extracting and processing CSS @font-face definitions in styles.
 * Font-face rules are permanent once injected and do not need cleanup.
 */

import type { FontFaceDescriptors } from '../injector/types';
import { breaksCSS } from '../parser/classify';

// ============================================================================
// CSS Formatting
// ============================================================================

const FONT_FACE_DESCRIPTOR_MAP: Record<string, string> = {
  src: 'src',
  fontWeight: 'font-weight',
  fontStyle: 'font-style',
  fontStretch: 'font-stretch',
  fontDisplay: 'font-display',
  unicodeRange: 'unicode-range',
  ascentOverride: 'ascent-override',
  descentOverride: 'descent-override',
  lineGapOverride: 'line-gap-override',
  sizeAdjust: 'size-adjust',
  fontFeatureSettings: 'font-feature-settings',
  fontVariationSettings: 'font-variation-settings',
};

/**
 * Format the inner declarations of a @font-face rule (no wrapper).
 * Used by the injector which needs selector and declarations separately.
 */
export function formatFontFaceDeclarations(
  family: string,
  descriptors: FontFaceDescriptors,
): string {
  const parts: string[] = [];

  parts.push(`font-family: "${family}";`);

  for (const [key, cssName] of Object.entries(FONT_FACE_DESCRIPTOR_MAP)) {
    const value = descriptors[key as keyof FontFaceDescriptors];
    if (value !== undefined && !breaksCSS(String(value))) {
      parts.push(`${cssName}: ${value};`);
    }
  }

  return parts.join(' ');
}

/**
 * Format a single @font-face rule as CSS.
 */
export function formatFontFaceRule(
  family: string,
  descriptors: FontFaceDescriptors,
): string {
  return `@font-face { ${formatFontFaceDeclarations(family, descriptors)} }`;
}

/**
 * Generate a content hash for deduplication of a single font-face rule.
 */
export function fontFaceContentHash(
  family: string,
  descriptors: FontFaceDescriptors,
): string {
  return JSON.stringify({ family, ...descriptors });
}

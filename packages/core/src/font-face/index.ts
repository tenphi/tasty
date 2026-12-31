/**
 * Font Face Utilities
 *
 * Utilities for extracting and processing CSS @font-face definitions in styles.
 * Font-face rules are permanent once injected and do not need cleanup.
 */

import type { FontFaceDescriptors } from '../injector/types';
import { formatDescriptors } from '../utils/format-descriptors';

// ============================================================================
// CSS Formatting
// ============================================================================

const DESCRIPTORS = [
  'src',
  'fontWeight',
  'fontStyle',
  'fontStretch',
  'fontDisplay',
  'unicodeRange',
  'ascentOverride',
  'descentOverride',
  'lineGapOverride',
  'sizeAdjust',
  'fontFeatureSettings',
  'fontVariationSettings',
] as const;

/**
 * Format the inner declarations of a @font-face rule (no wrapper).
 * Used by the injector which needs selector and declarations separately.
 */
export function formatFontFaceDeclarations(
  family: string,
  descriptors: FontFaceDescriptors,
): string {
  // Such as a quote in the name of a font that a user of the app uploaded.
  const name = family.replace(
    /["\\\n\r\f]/g,
    (sign) => `\\${sign.charCodeAt(0).toString(16)} `,
  );
  return `font-family: "${name}"; ${formatDescriptors(DESCRIPTORS, descriptors)}`;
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

/**
 * Counter Style Utilities
 *
 * Utilities for extracting and processing CSS @counter-style definitions in styles.
 * Counter-style rules are permanent once injected and do not need cleanup.
 */

import type { CounterStyleDescriptors } from '../injector/types';
import { formatDescriptors } from '../utils/format-descriptors';

// ============================================================================
// CSS Formatting
// ============================================================================

const DESCRIPTORS = [
  'system',
  'symbols',
  'additiveSymbols',
  'prefix',
  'suffix',
  'negative',
  'range',
  'pad',
  'fallback',
  'speakAs',
] as const;

/**
 * Format the inner declarations of a @counter-style rule (no wrapper).
 * Used by the injector which needs selector and declarations separately.
 */
export function formatCounterStyleDeclarations(
  descriptors: CounterStyleDescriptors,
): string {
  return formatDescriptors(DESCRIPTORS, descriptors);
}

/**
 * Format a @counter-style rule as CSS.
 */
export function formatCounterStyleRule(
  name: string,
  descriptors: CounterStyleDescriptors,
): string {
  return `@counter-style ${name} { ${formatCounterStyleDeclarations(descriptors)} }`;
}

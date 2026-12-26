/**
 * Style chunk definitions for CSS chunking optimization.
 *
 * Styles are grouped into chunks based on:
 * 1. Handler dependencies - styles that share a handler MUST be in the same chunk
 * 2. CSS properties - styles that set the same thing, such as a shorthand and
 *    its longhand, MUST be in the same chunk: the order of two classes on the
 *    page depends on what was rendered first
 * 3. Logical grouping - related styles grouped for better cache reuse
 *
 * See STYLE_CHUNKING_SPEC.md for detailed rationale.
 *
 * ============================================================================
 * ⚠️  CRITICAL ARCHITECTURAL CONSTRAINT: NO CROSS-CHUNK HANDLER DEPENDENCIES
 * ============================================================================
 *
 * A style handler receives the styles it handles (`handles`) and the ones it
 * only reads (`reads`). This creates a dependency graph where handlers read
 * multiple style props.
 *
 * **ALL styles a handler receives MUST be in the SAME chunk.**
 *
 * Why this matters:
 * 1. Each chunk computes a cache key from ONLY its own style values
 * 2. If a handler reads a style from another chunk, that value isn't in the cache key
 * 3. Changing the cross-chunk style won't invalidate this chunk's cache
 * 4. Result: stale CSS output or incorrect cache hits
 *
 * Example of a violation:
 * ```
 * // flowStyle handles 'flow' and reads 'display'
 * // If 'display' is in DISPLAY chunk and 'flow' is in LAYOUT chunk:
 * // - User sets { display: 'grid', flow: 'column' }
 * // - LAYOUT chunk caches CSS with flow=column, display=grid
 * // - User changes to { display: 'flex', flow: 'column' }
 * // - LAYOUT chunk cache key unchanged (only has 'flow')
 * // - Returns stale CSS computed with display=grid!
 * ```
 *
 * Before adding/moving styles, verify:
 * 1. Find all handlers that use this style (grep for its name in `createHandler()` calls)
 * 2. Ensure ALL names each of them handles or reads are in the same chunk
 * 3. Run `longhands.test.ts`, which asks the browser what each property sets
 *
 * For **custom** handlers registered through `configure({ handlers })` this is no
 * longer only a convention: `alignHandlerChunks()` in `styles/predefined.ts` pulls
 * any style name the lists in `style-chunk-map.ts` don't know into its handler's
 * existing chunk, and warns when a handler bridges two chunks defined there. The
 * lists are still hand-maintained, so the constraint must be checked by hand when
 * editing them.
 * ============================================================================
 */

import { isSelector } from '../utils/is-selector';

import { CHUNK_NAMES, getStyleChunk } from './style-chunk-map';

// ============================================================================
// Chunk Priority Order
// ============================================================================

/**
 * Chunk processing order. This ensures deterministic className allocation
 * regardless of style key order in the input.
 */
const CHUNK_ORDER: readonly string[] = [
  CHUNK_NAMES.APPEARANCE,
  CHUNK_NAMES.FONT,
  CHUNK_NAMES.DIMENSION,
  CHUNK_NAMES.DISPLAY,
  CHUNK_NAMES.LAYOUT,
  CHUNK_NAMES.POSITION,
  CHUNK_NAMES.MISC,
  CHUNK_NAMES.SUBCOMPONENTS,
] as const;

// ============================================================================
// Style Categorization
// ============================================================================

/**
 * Categorize style keys into chunks.
 *
 * Returns chunks in a deterministic order (by CHUNK_ORDER) regardless
 * of the order of keys in the input styles object.
 *
 * @param styles - The styles object to categorize
 * @returns Map of chunk name to array of style keys in that chunk (in priority order)
 */
export function categorizeStyleKeys(
  styles: Record<string, unknown>,
): Map<string, string[]> {
  // First pass: collect keys into chunks (unordered)
  const chunkData: Record<string, string[]> = {};

  // They reset styles of several chunks, so all of them go in one.
  const isSingle = styles.all || styles.grid;

  for (const key of Object.keys(styles)) {
    // Skip the $ helper key (used for selector combinators)
    // Skip @keyframes and @property (processed separately in useStyles)
    // Skip recipe (resolved before pipeline by resolveRecipes)
    if (
      key === '$' ||
      key === '@keyframes' ||
      key === '@property' ||
      key === '@font-face' ||
      key === '@counter-style' ||
      key === '@function' ||
      key === 'recipe'
    ) {
      continue;
    }

    // All selectors share their own chunk.
    const chunkName = isSelector(key)
      ? CHUNK_NAMES.SUBCOMPONENTS
      : isSingle
        ? CHUNK_NAMES.MISC
        : getStyleChunk(key);
    (chunkData[chunkName] ??= []).push(key);
  }

  // Second pass: build ordered Map based on CHUNK_ORDER
  const orderedChunks = new Map<string, string[]>();

  // Add chunks in priority order
  for (const chunkName of CHUNK_ORDER) {
    const styleKeys = chunkData[chunkName];
    if (styleKeys?.length) {
      // Sort keys within chunk for consistent cache key generation
      orderedChunks.set(chunkName, styleKeys.sort());
    }
  }

  // Handle any unknown chunks (shouldn't happen, but be defensive)
  for (const chunkName of Object.keys(chunkData)) {
    if (!orderedChunks.has(chunkName)) {
      orderedChunks.set(chunkName, chunkData[chunkName].sort());
    }
  }

  return orderedChunks;
}

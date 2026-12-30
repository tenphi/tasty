/**
 * Chunk-specific style rendering.
 *
 * Renders styles for a specific chunk by filtering the styles object
 * to only include relevant keys before passing to renderStyles.
 */

import type { RenderResult } from '../pipeline';
import { hasPipelineCacheEntry, renderStyles } from '../pipeline';
import { extractLocalPredefinedStates } from '../states';
import type { Styles } from '../styles/types';

import { generateChunkCacheKey } from './cacheKey';

/** The styles of one chunk, with the state aliases of all styles. */
function buildFilteredStyles(styles: Styles, styleKeys: string[]): Styles {
  const filteredStyles: Styles = { ...extractLocalPredefinedStates(styles) };

  for (const key of styleKeys) {
    const value = styles[key];
    if (value !== undefined) {
      filteredStyles[key] = value;
    }
  }

  return filteredStyles;
}

/**
 * Render styles for a specific chunk.
 *
 * On pipeline cache hit, avoids building the filtered styles object entirely.
 * Only constructs it on cache miss when the pipeline actually needs the styles.
 *
 * IMPORTANT: Local predefined states (e.g., '@mobile': '@media(w < 600px)')
 * are always included in the filtered styles, regardless of which chunk is
 * being rendered. This ensures that state references like '@mobile' in any
 * chunk can be properly resolved by the pipeline.
 *
 * @param styles - The full styles object
 * @param chunkName - Name of the chunk being rendered
 * @param styleKeys - Keys of styles belonging to this chunk
 * @param pipelineCacheKey - The key of the chunk, for a caller that has it
 * @returns RenderResult with rules for this chunk
 */
export function renderStylesForChunk(
  styles: Styles,
  chunkName: string,
  styleKeys: string[],
  pipelineCacheKey = generateChunkCacheKey(styles, chunkName, styleKeys),
): RenderResult {
  if (styleKeys.length === 0) {
    return { rules: [] };
  }

  // Fast path: skip building filteredStyles when pipeline has a cached result
  if (hasPipelineCacheEntry(pipelineCacheKey)) {
    return renderStyles(undefined, undefined, undefined, pipelineCacheKey);
  }

  // Cache miss: build filtered styles and run pipeline
  return renderStyles(
    buildFilteredStyles(styles, styleKeys),
    undefined,
    undefined,
    pipelineCacheKey,
  );
}

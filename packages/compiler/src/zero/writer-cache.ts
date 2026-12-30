/**
 * Internal shared CSSWriter cache for the zero-runtime Babel plugin.
 *
 * Kept in a separate non-exported module so `clearWriterCache` is not part
 * of the public `@tastyle/compiler/babel-plugin` entry surface. The Babel plugin
 * and its tests import from here directly.
 */

import type { PropertyGraph } from '@tastyle/core/internal/build';

import type { CSSWriter } from './css-writer';
import type { configuredStyles, ResolvedZeroConfig } from './config';

export interface WriterCacheEntry {
  writer: CSSWriter;
  configKey: string;
  /** The content of the configuration. */
  fingerprint: string | undefined;
  /** The `config` options known to have that content. */
  configOptions: WeakSet<object>;
  config: ResolvedZeroConfig;
  /** The first compiled file with styles. */
  firstFile?: string;
  isEarlyReadReported?: boolean;
  /** What the configuration writes. */
  configured: ReturnType<typeof configuredStyles>;
  /** What the styles of all files say about the custom properties. */
  graph: PropertyGraph;
}

export const writerCache = new Map<string, WriterCacheEntry>();

/** Clear the shared CSSWriter cache. Exposed for testing. */
export function clearWriterCache(): void {
  writerCache.clear();
}

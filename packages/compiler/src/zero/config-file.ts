/**
 * Loads a Tasty config file (`tasty.config.ts` and friends) through `jiti`.
 *
 * `jiti` is an optional peer dependency, needed only for `configFile`. It is
 * resolved on first use rather than imported, so the Babel plugin and the
 * Next.js wrappers load without it when the config is passed in directly.
 */

import { createRequire } from 'node:module';
import * as path from 'node:path';

import type { createJiti as createJitiType } from 'jiti';

const packageRequire = createRequire(import.meta.url);

let createJiti: typeof createJitiType | undefined;

function loadJiti(): typeof createJitiType {
  if (createJiti) return createJiti;

  let jitiPath: string;
  try {
    jitiPath = packageRequire.resolve('jiti');
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      error.code === 'MODULE_NOT_FOUND'
    ) {
      throw new Error(
        '[Tasty] `configFile` requires the optional `jiti` package. Install `jiti` or pass the imported config through `config` instead.',
        { cause: error },
      );
    }
    throw error;
  }

  createJiti = (
    packageRequire(jitiPath) as { createJiti: typeof createJitiType }
  ).createJiti;
  return createJiti;
}

/**
 * Makes Node read a file again, and the files it requires. `jiti` leaves
 * CommonJS and JSON files to Node, which keeps them.
 */
export function clearRequireCacheTree(filePath: string): void {
  let resolved: string;

  try {
    resolved = packageRequire.resolve(filePath);
  } catch {
    return;
  }

  const mod = packageRequire.cache[resolved];

  if (!mod) return;

  // Before the children, because one of them can require this file.
  delete packageRequire.cache[resolved];

  const dir = path.dirname(resolved);

  for (const child of mod.children) {
    if (child.id.startsWith(dir) && !child.id.includes('node_modules')) {
      clearRequireCacheTree(child.id);
    }
  }
}

/**
 * Load `file` fresh (no module cache) and return its default export, or what a
 * CommonJS or JSON file holds. Relative imports inside the file resolve from
 * `baseDir`, which defaults to the file's own directory.
 *
 * @throws When the file has only named exports: a config that is read as empty
 *   would lose its tokens and units without a word.
 */
export function loadConfigFile<T>(
  file: string,
  baseDir: string = path.dirname(file),
): T {
  const jiti = loadJiti()(baseDir, { moduleCache: false });
  const loaded = jiti(file) as T | { default: T };

  if (
    loaded &&
    typeof loaded === 'object' &&
    '__esModule' in loaded &&
    !('default' in loaded)
  ) {
    throw new Error(
      `[Tasty] ${file} has no default export. Write the configuration as \`export default { … }\`.`,
    );
  }

  // jiti returns the ESM namespace, so unwrap `default` when present.
  return loaded && typeof loaded === 'object' && 'default' in loaded
    ? (loaded.default as T)
    : (loaded as T);
}

/**
 * Stops at a Next.js config that a wrapper would lose, because it adds to an
 * object. TypeScript reports it too, but a `next.config.js` has no types.
 */
export function assertNextConfig(wrapper: string, nextConfig: object): void {
  if (typeof nextConfig === 'function' || 'then' in nextConfig) {
    throw new Error(
      `[Tasty] ${wrapper}() takes a config object, not a function or a promise. Write \`(phase) => ${wrapper}(options)(getConfig(phase))\`, and \`await\` a promise first.`,
    );
  }
}

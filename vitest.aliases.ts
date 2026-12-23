import { resolve } from 'node:path';

import tsconfig from './tsconfig.json' with { type: 'json' };

/**
 * Vite aliases for the `@tastyle/*` names, built from `paths` in
 * `tsconfig.json`, so tests and benchmarks load the same source file for a name
 * as the type checker.
 */
export const alias = Object.entries(tsconfig.compilerOptions.paths).map(
  ([name, [target]]) => ({
    // A `*` in the middle of a target is the name of one folder or file.
    find: new RegExp(
      `^${name.replaceAll('*', target.endsWith('*') ? '(.+)' : '([^/]+)')}$`,
    ),
    replacement: resolve(import.meta.dirname, target.replaceAll('*', '$1')),
  }),
);

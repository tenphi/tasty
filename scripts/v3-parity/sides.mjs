/**
 * The two builds that the check compares. Only this file knows package names
 * and paths in `dist/`.
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

/** Where a build with the layout of `@tenphi/tasty` keeps each part. */
function tastyLayout(dist) {
  return {
    entries: {
      react: new URL('index.js', dist).href,
      core: new URL('core/index.js', dist).href,
      ssr: new URL('ssr/index.js', dist).href,
      hydration: new URL('ssr/client.js', dist).href,
      babelPlugin: new URL('zero/babel.js', dist).href,
    },
    // What a source file imports `tastyStatic` from.
    staticImport: '@tenphi/tasty/static',
    // The names that the report replaces with `<package>`.
    packages: ['@tenphi/tasty'],
  };
}

export const published = {
  name: '3.27.1',
  ...tastyLayout(new URL('./', import.meta.resolve('tasty-v3'))),
};

export const current = {
  name: 'current',
  ...tastyLayout(new URL('../../dist/', import.meta.url)),
};

/**
 * Stops when the current build is missing, or when a build would load a React
 * of its own: every component would then fail, and look like a difference.
 */
export function checkSides() {
  if (!existsSync(fileURLToPath(current.entries.react))) {
    throw new Error('There is no build to compare. Run `pnpm build` first.');
  }

  const react = fileURLToPath(import.meta.resolve('react'));
  for (const side of [published, current]) {
    const used = createRequire(side.entries.react).resolve('react');
    if (used !== react) {
      throw new Error(`${side.name} loads another React: ${used}`);
    }
  }
}

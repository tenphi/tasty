/**
 * The two builds that the check compares. Only this file knows package names
 * and paths in `dist/`.
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { checkChanges } from './apply-changes.mjs';
import { currentChanges, publishedChanges } from './changes.mjs';

const v3Dist = new URL('./', import.meta.resolve('tasty-v3'));
const packages = new URL('../../packages/', import.meta.url);

export const published = {
  name: '3.27.1',
  entries: {
    react: new URL('index.js', v3Dist).href,
    core: new URL('core/index.js', v3Dist).href,
    ssr: new URL('ssr/index.js', v3Dist).href,
    hydration: new URL('ssr/client.js', v3Dist).href,
    babelPlugin: new URL('zero/babel.js', v3Dist).href,
  },
  // What a source file imports `tastyStatic` from.
  staticImport: '@tenphi/tasty/static',
  // The names that the report replaces with `<package>`.
  packages: ['@tenphi/tasty'],
  // How it writes the two reserved state keys of the corpora.
  stateKeys: new Map(),
  changes: publishedChanges,
};

export const current = {
  name: 'current',
  // `core` and `ssr` are core's own files, not a re-export of the React
  // package: the self-test copies what they import by a relative path.
  entries: {
    react: new URL('react/dist/index.js', packages).href,
    core: new URL('core/dist/index.js', packages).href,
    ssr: new URL('core/dist/ssr/index.js', packages).href,
    hydration: new URL('core/dist/ssr/client.js', packages).href,
    babelPlugin: new URL('compiler/dist/zero/babel.js', packages).href,
  },
  staticImport: '@tastyle/compiler/static',
  packages: ['@tastyle/react', '@tastyle/core', '@tastyle/compiler'],
  stateKeys: new Map([
    ['', '_'],
    ['_', '__'],
  ]),
  changes: currentChanges,
};

/**
 * Stops when the current build is missing, when a build would load a React of
 * its own, or when a change does not fit: the differences that follow would
 * hide the reason.
 */
export function checkSides() {
  if (
    Object.values(current.entries).some(
      (url) => !existsSync(fileURLToPath(url)),
    )
  ) {
    throw new Error('There is no build to compare. Run `pnpm build` first.');
  }

  const react = fileURLToPath(import.meta.resolve('react'));
  for (const side of [published, current]) {
    const used = createRequire(side.entries.react).resolve('react');
    if (used !== react) {
      throw new Error(`${side.name} loads another React: ${used}`);
    }
    checkChanges(side);
  }
}

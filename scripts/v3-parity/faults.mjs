/**
 * Faults for the self-test, put into a build as it loads: no file in `dist/`
 * changes.
 */
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';

/** Replaces a piece of the built code. */
export function withChange(side, from, to) {
  return { ...side, name: 'faulty', isFaulty: true, change: [from, to] };
}

/** The components use one copy of core, and the server entry another one. */
export function withTwoCores(side) {
  const { core, ssr } = side.entries;
  return {
    ...side,
    name: 'faulty',
    isFaulty: true,
    entries: { ...side.entries, core: `${core}?copy`, ssr: `${ssr}?copy` },
  };
}

/** Puts the fault of a side into this thread. */
export function installFault({ change }) {
  registerHooks({
    // What a copy imports by a relative path belongs to that copy.
    resolve(specifier, context, nextResolve) {
      const module = nextResolve(specifier, context);
      const isCopied =
        context.parentURL?.endsWith('?copy') && specifier.startsWith('.');
      return isCopied ? { ...module, url: `${module.url}?copy` } : module;
    },
    load(url, context, nextLoad) {
      const module = nextLoad(url, context);
      if (!change || !url.includes('/dist/') || module.format !== 'module') {
        return module;
      }
      return { ...module, source: String(module.source).replaceAll(...change) };
    },
  });
}

/** Puts a change into the bundle for the browser. */
export function createFaultPlugin({ change }) {
  return {
    name: 'fault',
    setup(build) {
      build.onLoad({ filter: /[\\/]dist[\\/].*\.js$/ }, async ({ path }) => ({
        contents: (await readFile(path, 'utf8')).replaceAll(...change),
      }));
    },
  };
}

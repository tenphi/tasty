/**
 * Loads a side with its changes. They are put into the code as it loads: no
 * file in `dist/` changes.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

function applyChanges(source, changes) {
  return changes.reduce(
    // A function, because `$&` has a meaning in a string.
    (code, [from, to]) => code.replaceAll(from, () => to),
    source,
  );
}

/** Stops when the code of a side does not have what a change replaces. */
export function checkChanges({ name, entries, changes }) {
  const folders = new Set(
    Object.values(entries).map((url) => url.replace(/(?<=\/dist\/).*/, '')),
  );
  let files = [...folders].flatMap((folder) =>
    readdirSync(fileURLToPath(folder), { recursive: true })
      .filter((file) => file.endsWith('.js'))
      .map((file) => readFileSync(new URL(file, folder), 'utf8')),
  );

  for (const change of changes) {
    if (!files.some((code) => code.includes(change[0]))) {
      throw new Error(`${name}: no code fits the change of "${change[0]}"`);
    }
    files = files.map((code) => applyChanges(code, [change]));
  }
}

/** Puts the changes of a side into what this thread imports from now on. */
export function installChanges({ changes }) {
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
      if (!url.includes('/dist/') || module.format !== 'module') return module;
      return {
        ...module,
        source: applyChanges(String(module.source), changes),
      };
    },
  });
}

/** Puts the changes of a side into its bundle for the browser. */
export function createChangesPlugin({ changes }) {
  return {
    name: 'changes',
    setup(build) {
      build.onLoad({ filter: /[\\/]dist[\\/].*\.js$/ }, async ({ path }) => ({
        contents: applyChanges(await readFile(path, 'utf8'), changes),
      }));
    },
  };
}

/**
 * Loads a copy of Tasty's core build where React is not installed, as in a
 * project that only uses the build-time API (`@tenphi/tasty/zero`).
 *
 * The core build imports React only to read `React.cache`, and its style
 * cache works without it. The commands render no components, so the modules
 * of that import graph get an empty `react` instead, through a Node module
 * hook. Every other module still needs the real one: a setup that imports
 * `@tenphi/tasty`, whose components need React, fails to import as it would
 * in the app.
 *
 * Node runs this module twice where it has no `registerHooks()`: here, and as
 * the hooks module `register()` loads off the main thread. Keep its top level
 * free of side effects.
 */
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { dirname, resolve as resolvePath } from 'node:path';
import { pathToFileURL } from 'node:url';

const EMPTY_REACT = `data:text/javascript,${encodeURIComponent('export default {};')}`;

/** The modules, by URL, whose `react` import gets the empty one. */
const withoutReact = new Set();
let installed = false;

/** Whether code in `file` can import react. */
export function canImportReact(file) {
  try {
    nodeModule.createRequire(file).resolve('react');
    return true;
  } catch {
    return false;
  }
}

/**
 * Gives every module that `file` imports through relative paths, itself
 * included, an empty `react`. Returns false on a Node without module hooks
 * (before 20.6), where nothing changes.
 */
export function loadWithoutReact(file) {
  const graph = importGraph(file);
  if (typeof nodeModule.registerHooks === 'function') {
    if (!installed) nodeModule.registerHooks({ resolve });
  } else if (typeof nodeModule.register === 'function') {
    nodeModule.register(import.meta.url, { data: [...graph] });
  } else {
    return false;
  }
  installed = true;
  for (const url of graph) withoutReact.add(url);
  return true;
}

/** The URLs of `file` and of the files it imports through relative paths. */
function importGraph(file) {
  const urls = new Set();
  const visit = (path) => {
    const url = pathToFileURL(path).href;
    if (urls.has(url)) return;
    urls.add(url);
    const code = readFileSync(path, 'utf8');
    for (const [, spec] of code.matchAll(
      /\b(?:from|import)\s*["'](\.\.?\/[^"']+)["']/g,
    )) {
      visit(resolvePath(dirname(path), spec));
    }
  };
  visit(file);
  return urls;
}

/** Hook: the off-thread copy of this module learns its modules here. */
export function initialize(urls) {
  for (const url of urls) withoutReact.add(url);
}

/** Hook: an empty `react` for the modules in `withoutReact`. */
export function resolve(specifier, context, nextResolve) {
  if (specifier === 'react' && withoutReact.has(context.parentURL)) {
    return { url: EMPTY_REACT, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}

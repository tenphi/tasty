/**
 * What the loader of `tastyle-static.css` does in `withTastyZero()`. A compiled
 * module imports that file as it is, for the CSS of the configuration, and with
 * its own CSS in the query.
 */

import { getConfigDeps, readImportedCSS } from './build-css';
import type { BuildOptions } from './build-css';

/** The part of the context of a webpack loader that is used here. */
interface LoaderContext {
  resourceQuery: string;
  /** Set in the dev server of webpack, and never in Turbopack. */
  hot?: boolean;
  getOptions(): BuildOptions;
  addDependency(file: string): void;
  cacheable(flag: boolean): void;
}

export function loadCSS(context: LoaderContext): string {
  const query = context.resourceQuery.slice(1);
  const options = context.getOptions();
  const configDeps = query ? [] : getConfigDeps(options);

  for (const file of configDeps) context.addDependency(file);

  const css = readImportedCSS(options, query);

  if (query || !context.hot) return css;

  // The dev server loads the CSS of a page again only when a CSS file has new
  // content under the same name. The CSS of a module is in the name of its
  // import, so this file gets new content in each build instead.
  context.cacheable(false);
  return `${css}\n/* ${Date.now()} */`;
}

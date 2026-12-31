/**
 * Vite plugin for tasty-zero.
 *
 * It runs the tasty-zero Babel plugin on the files that call `tastyStatic()`.
 * As with `withTastyZero()`, each of them imports its own CSS, and that of the
 * configuration. The imports lead to modules that exist only in Vite, which
 * bundles them like the CSS files of the app. So a build has all rules, in the
 * order of the imports, whatever file is compiled first.
 *
 * @example
 * ```ts
 * // vite.config.ts
 * import { tastyVite } from '@tastyle/compiler/zero/vite';
 * import { defineConfig } from 'vite';
 *
 * export default defineConfig({ plugins: [tastyVite()] });
 * ```
 */

import * as path from 'path';

import { transformSync } from '@babel/core';
import type { DevEnvironment, Plugin } from 'vite';

import babelPlugin from './babel';
import type { TastyZeroBabelOptions } from './babel';
import { getConfigDeps, readImportedCSS } from './build-css';
import type { BuildOptions } from './build-css';
import { keepRuntimeConfig } from './config';

/**
 * The options of the Babel plugin, without those about the CSS file. A relative
 * path in `configFile` and `configDeps` starts at the `root` of Vite.
 */
export type TastyViteOptions = Omit<
  TastyZeroBabelOptions,
  'output' | 'injectImport'
>;

const CSS_FILE = 'tastyle-static.css';

/** Code to compile. */
const STATIC_CODE = /tastyStatic|@tastyle\/compiler\/static/;

/** An import from compiled code. The query is the CSS of the file. */
const CSS_IMPORT = /(?:^|\/)tastyle-static\.css(?:\?(.*))?$/;

/** What Vitest 5 gives to a plugin, as far as this one needs it. */
interface VitestContext {
  defineCacheKeyGenerator?: (
    getKey: (file: { id: string; sourceCode: string }) => false | undefined,
  ) => void;
}

const withoutQuery = (id: string) => id.replace(/\?.*/, '');

/** The id of the CSS module of a file. */
const cssIdOf = (id: string) => `${id.replace('?', '_')}.${CSS_FILE}`;

/**
 * The plugin. It goes into `plugins` of the Vite config, and needs no other one
 * that runs Babel. Its type doesn't name Vite, which is an optional peer.
 */
export function tastyVite(options: TastyViteOptions = {}): { name: string } {
  /** The CSS modules, by id. */
  const styles = new Map<string, string>();
  /** The other files that a compiled file, by id, has its bases from. */
  const baseFiles = new Map<string, Set<string>>();
  let root: string;
  let buildOptions: BuildOptions;
  /** Of all dev servers: Nuxt has one for the browser and one for its server. */
  const environments = new Set<DevEnvironment>();

  function setCSS(id: string, css: string): void {
    if (styles.get(id) === css) return;
    styles.set(id, css);

    // The new time gives the module a new URL, so the browser loads it again.
    // For a page of Astro, only the server compiles the file, and the browser
    // loads only the CSS. So the modules of both have to know.
    for (const { moduleGraph } of environments) {
      for (const module of moduleGraph.getModulesByFile(id) ?? []) {
        module.transformResult = null;
        module.lastHMRTimestamp = Date.now();
        // Vite can still be processing the old CSS. This drops its result.
        module.lastInvalidationTimestamp = module.lastHMRTimestamp;
      }
    }
  }

  /**
   * What an edit of a file changes besides its own modules: the files that have
   * a base from it, or all files if it is a part of the configuration, and the
   * CSS of these files.
   */
  function getAffected(file: string, graph: DevEnvironment['moduleGraph']) {
    const changed = path.resolve(file);
    const isConfig = getConfigDeps(buildOptions).includes(changed);
    const dependents = [...baseFiles].flatMap(
      ([id, files]) =>
        ((isConfig || files.has(changed)) && graph.getModuleById(id)) || [],
    );
    const compiled = [...(graph.getModulesByFile(file) ?? []), ...dependents];
    const cssIds = isConfig
      ? [...styles.keys()]
      : compiled.map(({ id }) => cssIdOf(id ?? ''));
    const css = cssIds.flatMap((id) => [...(graph.getModulesByFile(id) ?? [])]);

    return { dependents, css };
  }

  const plugin: Plugin & { configureVitest(context: VitestContext): void } = {
    name: 'tasty-zero',
    enforce: 'pre',

    configResolved(config) {
      const fromRoot = (file: string) => path.resolve(root, file);
      root = config.root;
      buildOptions = {
        ...options,
        configFile: options.configFile && fromRoot(options.configFile),
        configDeps: options.configDeps?.map(fromRoot),
        cssFile: fromRoot(CSS_FILE),
        output: fromRoot(CSS_FILE),
      };
    },

    configureServer(server) {
      for (const environment of Object.values(server.environments)) {
        environments.add(environment);
      }
    },

    // Vitest keeps the compiled files between runs. But here they depend on the
    // configuration and on other files, and their CSS is only in this process.
    // In watch mode, it would also keep that CSS after an edit.
    configureVitest({ defineCacheKeyGenerator }: VitestContext) {
      defineCacheKeyGenerator?.(({ id, sourceCode }) =>
        id.includes(CSS_FILE) || STATIC_CODE.test(sourceCode)
          ? false
          : undefined,
      );
    },

    // A dev server calls it for each of its environments when it closes.
    closeBundle() {
      environments.delete(this.environment as DevEnvironment);
    },

    transform: {
      filter: {
        id: {
          include: /\.[cm]?[jt]sx?(?:\?|$)|\.astro$/,
          exclude: /\/node_modules\//,
        },
        code: STATIC_CODE,
      },
      handler(code, id) {
        for (const file of getConfigDeps(buildOptions)) this.addWatchFile(file);

        const {
          code: compiled,
          map,
          metadata,
        } = keepRuntimeConfig(() =>
          transformSync(code, {
            filename: withoutQuery(id),
            babelrc: false,
            configFile: false,
            sourceMaps: true,
            // Vite joins the maps of its plugins.
            inputSourceMap: false,
            parserOpts: {
              plugins: [
                'decorators-legacy',
                'decoratorAutoAccessors',
                ...(/\.[cm]?tsx?(?:\?|$)/.test(id)
                  ? ['typescript' as const]
                  : []),
                // In a `.ts` file, `<Type>value` is not JSX.
                ...(/\.[cm]?ts(?:\?|$)/.test(id) ? [] : ['jsx' as const]),
              ],
            },
            plugins: [[babelPlugin, buildOptions]],
          }),
        )!;
        baseFiles.set(id, metadata.tastyBaseFiles);
        for (const file of metadata.tastyBaseFiles) this.addWatchFile(file);

        return {
          code: compiled!,
          map: map as { mappings: string },
          // A file that extends a base only imports it. When the package has
          // `sideEffects: false`, a bundler drops such an import, and the rules
          // of the base with it.
          moduleSideEffects: true,
        };
      },
    },

    resolveId: {
      filter: { id: /tastyle-static\.css/ },
      handler(source, importer) {
        const match = CSS_IMPORT.exec(source);

        // An id, or its path from the root, as a page asks for it.
        if (!match)
          return styles.has(withoutQuery(source)) ? source : root + source;

        // The id has the name of the file, not of its CSS. So a dev server puts
        // new CSS in the place of the old, and the order of the rules stays.
        const [, query = ''] = match;
        const id = cssIdOf(query ? importer! : `${root}/config`);
        setCSS(
          id,
          keepRuntimeConfig(() => readImportedCSS(buildOptions, query)),
        );
        return id;
      },
    },

    load: {
      filter: { id: /tastyle-static\.css/ },
      handler: (id) => styles.get(withoutQuery(id)),
    },

    // Vite doesn't compile a file again when one that it imports has changed.
    // But its CSS has the styles of the bases that it extends, and the recipes,
    // states and units of the configuration.
    // Vitest has no hot updates, and takes what is still valid before it
    // compiles the edited file.
    watchChange(file) {
      for (const { moduleGraph } of environments) {
        const { dependents, css } = getAffected(file, moduleGraph);
        for (const module of [...dependents, ...css]) {
          moduleGraph.invalidateModule(module);
        }
      }
    },

    hotUpdate({ file, modules }) {
      const { config, moduleGraph } = this.environment;
      const { dependents, css } = getAffected(file, moduleGraph);
      // On the server, Astro keeps the CSS of a page until a CSS module changes.
      return config.consumer === 'client'
        ? [...modules, ...dependents]
        : [...modules, ...dependents, ...css];
    },
  };

  return plugin;
}

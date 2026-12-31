/**
 * Next.js configuration wrapper for tasty-zero.
 *
 * Supports both webpack and Turbopack bundlers:
 * - **webpack**: Injects a babel-loader rule with the tasty-zero Babel plugin
 *   via `webpack()` config hook. Config is passed as a jiti factory function.
 * - **Turbopack**: Adds a `turbopack.rules` entry with babel-loader and
 *   JSON-serializable options (`configFile` path instead of a function).
 *   The Babel plugin loads the config internally via jiti.
 *
 * Each module imports its own CSS: the plugin writes it into the query of an
 * import of `tastyle-static.css`, and the loader of that file reads it from
 * there. So the CSS is right whatever process transforms a module, and when the
 * bundler takes the module from its cache. One file for all modules can't do
 * that: the bundler reads it before the last module is transformed.
 *
 * @example
 * ```javascript
 * // next.config.js
 * const { withTastyZero } = require('@tastyle/compiler/zero/next');
 *
 * module.exports = withTastyZero({
 *   configFile: './app/tasty-zero.config.ts',
 * })({
 *   // your Next.js config
 * });
 * ```
 */

import { readFileSync } from 'fs';
import { createRequire } from 'module';
import * as path from 'path';
import { fileURLToPath } from 'url';

import type { TastyZeroConfig } from './babel';
import type { BuildOptions } from './build-css';
import { assertNextConfig, loadConfigFile } from './config-file';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** The CSS file of this package that the compiled modules import. */
const CSS_FILE = 'tastyle-static.css';

// Next.js types (inline to avoid requiring next as a dependency)
interface WebpackConfigContext {
  isServer: boolean;
  dev: boolean;
  buildId: string;
  dir: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- webpack/Next.js config types are complex */
interface TurbopackLoaderItem {
  loader: string;
  options?: Record<string, unknown>;
}

interface TurbopackRuleConfig {
  loaders: (string | TurbopackLoaderItem)[];
  as?: string;
  condition?: unknown;
}

/** The rules of Next.js 15, by condition. */
type TurbopackRulesByCondition = Record<string, TurbopackRuleConfig | false>;

interface TurbopackConfig {
  rules?: Record<
    string,
    TurbopackRuleConfig | TurbopackRuleConfig[] | TurbopackRulesByCondition
  >;
  [key: string]: unknown;
}

export interface NextConfig {
  webpack?: (config: any, context: WebpackConfigContext) => any;
  turbopack?: TurbopackConfig;
  [key: string]: unknown;
}

export interface TastyZeroNextOptions {
  /**
   * Whether to enable the plugin.
   * @default true
   */
  enabled?: boolean;

  /**
   * Tasty configuration for build-time processing.
   * For static configs that don't change during dev.
   *
   * For configs that depend on theme files, use `configFile` instead.
   */
  config?: TastyZeroConfig;

  /**
   * Path to a TypeScript/JavaScript module that exports the tasty zero config
   * as its default export. The module is re-evaluated on each
   * compilation, enabling hot reload when the file (or its imports) change.
   *
   * @example './app/tasty-zero.config.ts'
   */
  configFile?: string;

  /**
   * Extra file paths (relative to project root) that the config depends on.
   * When any of these files change, the Babel cache is invalidated and
   * the config is re-evaluated.
   *
   * The `configFile` itself is always tracked automatically.
   * Use this for transitive dependencies that aren't directly imported
   * by the config file, or when using `config` instead of `configFile`.
   *
   * @example ['./app/theme.ts']
   */
  configDeps?: string[];

  /**
   * Output mode for extracted CSS.
   *
   * - `'file'` (default): CSS goes to the CSS files of the app, like the CSS
   *   that a module imports.
   * - `'inject'`: CSS is embedded inline in JS and injected at runtime.
   *   Best for reusable components and extensions.
   *
   * @default 'file'
   */
  mode?: 'file' | 'inject';
}

/** The version of Next.js in the app: `[15, 3]` for 15.3.0. */
function getNextVersion(projectRequire: NodeRequire): [number, number] {
  try {
    const { version } = projectRequire('next/package.json');
    const [major, minor] = version.split('.');
    return [Number(major), Number(minor)];
  } catch {
    return [Infinity, 0]; // The newest one
  }
}

/**
 * Next.js 15.3 also compiles files of its own with the loader, and looks for it
 * from there. `next start` can do without it.
 */
function findBabelLoader(projectRequire: NodeRequire): string {
  try {
    return projectRequire.resolve('babel-loader');
  } catch {
    return 'babel-loader';
  }
}

/** The versions of what compiles the styles, and what is missing. */
function getToolVersions(packageDir: string, projectDir: string): string {
  const { resolve } = createRequire(import.meta.url);

  return [
    packageDir,
    '@babel/core',
    '@babel/helper-plugin-utils',
    '@babel/types',
    'babel-loader',
    'jiti',
  ]
    .map((name) => {
      try {
        const file = resolve(`${name}/package.json`, {
          paths: [packageDir, projectDir],
        });
        return JSON.parse(readFileSync(file, 'utf8')).version;
      } catch {
        return 'none';
      }
    })
    .join();
}

/**
 * Next.js configuration wrapper for tasty-zero.
 * Configures both webpack and Turbopack bundlers automatically.
 */
export function withTastyZero(options: TastyZeroNextOptions = {}) {
  const {
    enabled = true,
    config: tastyConfig,
    configFile,
    configDeps = [],
    mode,
  } = options;

  const wrap = (nextConfig: NextConfig = {}): NextConfig => {
    assertNextConfig('withTastyZero', nextConfig);

    if (!enabled) {
      return nextConfig;
    }

    const projectDir = process.cwd();
    const babelPluginPath = path.resolve(__dirname, 'babel.js');
    const packageDir = path.resolve(__dirname, '../..');
    const cssFile = path.join(packageDir, CSS_FILE);
    const cssLoaderPath = path.join(packageDir, 'tastyle-static-loader.cjs');
    const configLoaderPath = path.join(packageDir, 'tastyle-config-loader.cjs');

    const absoluteConfigFile = configFile
      ? path.resolve(projectDir, configFile)
      : undefined;

    const allDeps = [
      ...(absoluteConfigFile ? [absoluteConfigFile] : []),
      ...configDeps.map((dep) => path.resolve(projectDir, dep)),
    ];

    // --- Turbopack configuration ---
    // Turbopack loader options must be JSON-serializable (no functions).
    // The Babel plugin loads config internally via `configFile` path + jiti.
    const turbopackPluginOptions = {
      cssFile,
      output: path.join(projectDir, CSS_FILE),
      ...(mode ? { mode } : {}),
      ...(absoluteConfigFile
        ? { configFile: absoluteConfigFile }
        : tastyConfig
          ? { config: tastyConfig }
          : {}),
      ...(allDeps.length > 0 ? { configDeps: allDeps } : {}),
      // The plugin doesn't read it. Turbopack keeps a result, or an error, until
      // a file or an option changes, also after a restart and between builds. It
      // would not see that you updated this package, or installed a missing one.
      toolVersions: getToolVersions(packageDir, projectDir),
    };
    const turbopackBabelOptions: Record<string, unknown> = {
      babelrc: false,
      configFile: false,
      parserOpts: {
        plugins: ['typescript', 'jsx', 'decorators-legacy'],
      },
      plugins: [[babelPluginPath, turbopackPluginOptions]],
    };

    // Next.js ignores what it doesn't know. So with the rule of another version
    // Babel compiled all packages.
    const projectRequire = createRequire(path.join(projectDir, 'package.json'));
    const [major, minor] = getNextVersion(projectRequire);
    const isNext16 = major >= 16;
    const loaders = [
      {
        loader: isNext16 ? 'babel-loader' : findBabelLoader(projectRequire),
        options: turbopackBabelOptions,
      },
      // The last one runs first.
      ...(allDeps.length > 0
        ? [{ loader: configLoaderPath, options: { files: allDeps } }]
        : []),
    ];

    const existingTurbopack = nextConfig.turbopack || {};
    const existingRules = existingTurbopack.rules || {};

    const existingExperimental =
      (nextConfig.experimental as Record<string, unknown>) || {};

    return {
      ...nextConfig,

      ...(isNext16 && {
        experimental: {
          ...existingExperimental,
          turbopackUseBuiltinBabel: true,
        },
      }),

      ...((major > 15 || minor >= 3) && {
        turbopack: {
          ...existingTurbopack,
          rules: {
            ...existingRules,
            // In an unusual order: a rule of the app can have the usual key.
            '*.{tsx,ts,jsx,js}': isNext16
              ? { condition: { not: 'foreign' }, loaders }
              : { foreign: false, default: { loaders } },
            [CSS_FILE]: {
              loaders: [
                { loader: cssLoaderPath, options: turbopackPluginOptions },
              ],
            },
          },
        },
      }),

      webpack(config: any, context: WebpackConfigContext) {
        const { dir } = context;

        const wpProjectDir = dir || projectDir;
        const projectRequire = createRequire(
          path.resolve(wpProjectDir, 'package.json'),
        );

        const wpAbsoluteConfigFile = configFile
          ? path.resolve(wpProjectDir, configFile)
          : undefined;

        const wpAllDeps = [
          ...(wpAbsoluteConfigFile ? [wpAbsoluteConfigFile] : []),
          ...configDeps.map((dep) => path.resolve(wpProjectDir, dep)),
        ];

        const babelPluginOptions: BuildOptions = {
          cssFile,
          output: path.join(wpProjectDir, CSS_FILE),
          ...(mode ? { mode } : {}),
        };

        if (wpAbsoluteConfigFile) {
          babelPluginOptions.config = () =>
            loadConfigFile<TastyZeroConfig>(wpAbsoluteConfigFile, wpProjectDir);
        } else if (tastyConfig) {
          babelPluginOptions.config = tastyConfig;
        }

        if (wpAllDeps.length > 0) {
          babelPluginOptions.configDeps = wpAllDeps;
        }

        if (context.dev && !context.isServer) {
          // The dev server puts the CSS of a layout or a page in one file. That
          // of the configuration gets its own, or a page repeats it after the
          // rules of its layout and overrides them.
          config.optimization.splitChunks = {
            cacheGroups: {
              default: false,
              defaultVendors: false,
              tastyleStatic: {
                name: 'tastyle-static',
                test: (module: any) =>
                  module.type === 'css/mini-extract' &&
                  module.identifier().includes(`${CSS_FILE}|`),
                chunks: 'all',
                enforce: true,
              },
            },
          };
        }

        config.module.rules.push(
          {
            test: /\.(tsx?|jsx?)$/,
            exclude: /node_modules/,
            use: [
              {
                loader: projectRequire.resolve('babel-loader'),
                options: {
                  babelrc: false,
                  configFile: false,
                  parserOpts: {
                    plugins: ['typescript', 'jsx', 'decorators-legacy'],
                  },
                  plugins: [[babelPluginPath, babelPluginOptions]],
                },
              },
            ],
          },
          {
            test: cssFile,
            use: [{ loader: cssLoaderPath, options: babelPluginOptions }],
          },
        );

        if (typeof nextConfig.webpack === 'function') {
          return nextConfig.webpack(config, context);
        }

        return config;
      },
    };
  };

  // The type of a config is different in each version of Next.js. A function or a
  // promise is not one, because this adds to an object.
  return wrap as <
    T extends object & { length?: never; then?: never } = NextConfig,
  >(
    nextConfig?: T,
  ) => T;
}

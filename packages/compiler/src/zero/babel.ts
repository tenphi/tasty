/**
 * Babel plugin for zero-runtime tasty static site generation.
 *
 * Transforms:
 * - `tastyStatic(styles)` → StaticStyle object { className, styles, toString() }
 * - `tastyStatic(base, styles)` → StaticStyle object with merged styles
 * - `tastyStatic(selector, styles)` → removed entirely
 *
 * Usage:
 * ```javascript
 * // babel.config.js
 * module.exports = {
 *   plugins: [
 *     ['@tastyle/compiler/babel-plugin', { output: 'public/tasty.css' }]
 *   ]
 * };
 * ```
 */

import * as fs from 'fs';
import * as path from 'path';

import { declare } from '@babel/helper-plugin-utils';
import * as t from '@babel/types';

import type {
  CounterStyleDescriptors,
  FontFaceInput,
  FunctionDefinition,
  KeyframesSteps,
  RecipeStyles,
  Styles,
} from '@tastyle/core';
import {
  createPropertyGraph,
  DEFAULT_ZERO_NAME_PREFIX,
  formatPropertyTypes,
  mergeStyles,
  resolveRecipesWith,
} from '@tastyle/core/internal/build';

import {
  extractAtRules,
  extractCSSFromStyles,
  getBuild,
  getConfigDeps,
  getConfigKey,
} from './build-css';
import type { BuildOptions } from './build-css';
import { CSSWriter } from './css-writer';
import type { TastyZeroConfig } from './babel-types';
export type { TastyZeroConfig } from './babel-types';
import { functionsForExtraction, reapplyZeroConfig } from './config';
import type { ResolveImportOption } from './module-resolver';
import type { WriterCacheEntry } from './writer-cache';
import {
  StaticBaseError,
  exportName,
  isTastyStatic,
  resolveBaseStyles,
  scopeSite,
} from './static-base';
import type { StaticBaseContext } from './static-base';
import { evaluateObjectExpression, unwrap } from './static-eval';
import type { Fail } from './static-eval';
import {
  extractCounterStyleFromStyles,
  extractFontFaceFromStyles,
  extractFunctionsFromStyles,
  extractKeyframesFromStyles,
  extractPropertiesFromStyles,
  extractChunks,
  renderSelectorCSS,
  setExtractorNamePrefix,
} from './extractor';
import type {
  ExtractedChunk,
  ExtractedCounterStyle,
  ExtractedFontFace,
  ExtractedFunction,
  ExtractedKeyframes,
  ExtractedProperty,
  PropertyExtractionOptions,
} from './extractor';

import type { NodePath, PluginPass } from '@babel/core';

/**
 * Options for the `@tastyle/compiler/babel-plugin` Babel plugin.
 */
export interface TastyZeroBabelOptions {
  /** Output path for generated CSS (default: 'tasty.css') */
  output?: string;
  /**
   * Tasty configuration for build-time processing.
   * Can be a static object or a factory function that returns fresh config.
   * A factory is called again when a file in `configDeps` changes, enabling
   * hot reload of config values that depend on external files (e.g. theme
   * tokens).
   */
  config?: TastyZeroConfig | (() => TastyZeroConfig);
  /**
   * Path of a TypeScript/JavaScript module that default-exports a
   * `TastyZeroConfig` object: absolute, or from the working directory. The
   * module is loaded via jiti on each plugin invocation, enabling hot reload
   * when the file changes.
   *
   * This option is JSON-serializable and is the primary way Turbopack
   * passes config to the Babel plugin (since Turbopack loader options
   * must be plain primitives/objects/arrays).
   *
   * When both `config` and `configFile` are set, `config` takes precedence.
   *
   * @example './src/tasty-zero.config.ts'
   */
  configFile?: string;
  /**
   * Paths of files whose content affects the generated CSS: absolute, or from
   * the working directory.
   * When any of these files change, babel-loader invalidates its cache
   * and re-runs the plugin with fresh config values.
   *
   * Typically includes theme files that define Glaze palettes or token values.
   */
  configDeps?: string[];
  /**
   * Automatically replace `@tastyle/compiler/static` imports with an import
   * of the generated CSS file. A bundler can read that file before the last
   * module is compiled, and then the build misses rules. In Vite, use
   * `tastyVite()`. In another bundler, set `false` and load the file with a
   * `<link>`, or use `mode: 'inject'`.
   *
   * @default true
   */
  injectImport?: boolean;
  /**
   * Output mode for extracted CSS.
   *
   * - `'file'` (default): CSS is written to a single output file and
   *   the `@tastyle/compiler/static` import is rewritten to import that file.
   * - `'inject'`: CSS is embedded inline in the JS output and injected
   *   at runtime via a tiny injector from `@tastyle/compiler/static/inject`.
   *   No CSS file is written. Each `tastyStatic` call becomes
   *   self-contained. Best for reusable components and extensions.
   *
   * When `mode` is `'inject'`, `output` and `injectImport` are ignored.
   *
   * @default 'file'
   */
  mode?: 'file' | 'inject';
  /**
   * Maps an import to a file, for the base of `tastyStatic(base, styles)`
   * when it comes from another module through an alias the plugin can't
   * follow on its own, such as a bundler's `resolve.alias`.
   *
   * The plugin reads the module the base is imported from, so it needs its
   * file. It follows relative paths, tsconfig.json or jsconfig.json `paths`
   * and `baseUrl`, package.json `imports` and `exports`, and node_modules.
   * This function is asked first: return an absolute path, or one relative to
   * the importing file (an extension and `/index` may be left out), or `null`
   * to leave the import to the built-in resolution.
   *
   * @example
   * resolve: (source) =>
   *   source.startsWith('~/')
   *     ? path.resolve('src', source.slice(2))
   *     : null
   */
  resolve?: ResolveImportOption;
}

interface PluginState extends PluginPass {
  /** How `tastyStatic(base, styles)` reads its base in this file */
  staticBase: StaticBaseContext;
  /** Absolute path of the file, for resolving the imports of bases */
  sourcePath: string;
  /** Current source file path (for devMode source comments) */
  sourceFile?: string;
  /** Whether this file added CSS blocks to the writer (via tastyStatic calls) */
  _fileAddedCSS?: boolean;
  /** Whether this file imports the CSS, or the function that injects it */
  hasOutputImport?: boolean;
  /** How many `tastyStatic(selector, styles)` calls of this file are compiled */
  selectorCalls: number;
  /** Collects the CSS of the build, or of this file alone with `cssFile` */
  cssWriter: CSSWriter;
  /** How the types of custom properties are found in this file */
  propertyOptions: PropertyExtractionOptions;
}

/**
 * The plugin's call signature, written out rather than inferred from
 * `declare()` so the published declaration names no Babel types: Babel 7's
 * come from `@types/babel__core`, Babel 8 ships its own, and the two name the
 * plugin object differently.
 */
type TastyZeroBabelPlugin = (
  api: object,
  options: TastyZeroBabelOptions | null | undefined,
  dirname: string,
) => object;

const plugin = declare<PluginState, BuildOptions>((api, options) => {
  // `^7.0.0-0` is what `assertVersion(7)` checks; Babel 8 rejects that number.
  api.assertVersion('^7.0.0-0 || ^8.0.0-0');

  const mode = options.mode ?? 'file';
  const outputPath = options.output || 'tasty.css';
  const resolvedOutputPath = path.resolve(outputPath);
  const injectImport = options.injectImport ?? true;
  const cssFile = mode === 'file' ? options.cssFile : undefined;

  if (mode === 'file' && injectImport && !cssFile) {
    const dir = path.dirname(resolvedOutputPath);

    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (!fs.existsSync(resolvedOutputPath)) {
      fs.writeFileSync(
        resolvedOutputPath,
        '/* Generated by @tastyle/compiler/zero - DO NOT EDIT */\n',
      );
    }
  }

  const configDeps = getConfigDeps(options);
  const configKey = getConfigKey(configDeps);

  // Register external dependencies for babel-loader cache invalidation.
  // When any configDeps file changes, babel-loader discards the cached
  // transform result and re-runs the plugin, picking up fresh config.
  if (configDeps.length > 0) {
    // Babel calls this again before it reuses the plugin for another file.
    api.cache.using(() => getConfigKey(configDeps));

    for (const dep of configDeps) {
      try {
        (
          api as unknown as { addExternalDependency(path: string): void }
        ).addExternalDependency(dep);
      } catch {
        // addExternalDependency may not be available in all environments
      }
    }
  } else {
    api.cache.forever();
  }

  const entry = getBuild(options, configKey);
  // The engine state is process-wide: another output's build, `withTastyNext()`
  // or `/zero` `configure()` may have replaced this one's since it was cached.
  entry.config = reapplyZeroConfig(entry.config);
  const config = entry.config;
  const sourceConfig = config.source;
  const devMode = sourceConfig.devMode ?? false;
  // When the writer entry was reused from a previous Babel invocation
  // (configChanged=false), make sure the extractor's module-level prefix
  // still matches this build's config — module state can outlive a
  // single configure() call across worker reuse.
  setExtractorNamePrefix(sourceConfig.namePrefix ?? DEFAULT_ZERO_NAME_PREFIX);

  // The properties of the configuration are registered once per output, as the
  // runtime registers them. A `tastyStatic()` call leaves them alone.
  const propertyOptions = {
    autoPropertyTypes: sourceConfig.autoPropertyTypes,
    keyframes: config.normalized.keyframes,
    configured: entry.configured,
  };

  // The CSS of the configuration. Each file of inject mode has it.
  const configCSS: (string | undefined)[] = [];
  if (mode === 'inject') {
    configCSS.push(
      [
        ...entry.configured.properties.values(),
        formatPropertyTypes(entry.configured.types.values()),
      ]
        .filter(Boolean)
        .join('\n'),
      extractCSSFromStyles(':root', config.normalized.tokens),
    );
    for (const [selector, styles] of Object.entries(
      config.normalized.globalStyles,
    )) {
      const css = [
        ...extractAtRules(styles),
        extractCSSFromStyles(selector, styles, config.normalized.keyframes),
      ].filter(Boolean);
      configCSS.push(css.join('\n\n'));
    }
  }

  /** The import that compiled code needs. Null when the file has it already. */
  function takeOutputImport(state: PluginState): t.ImportDeclaration | null {
    if (state.hasOutputImport || (mode === 'file' && !injectImport))
      return null;
    state.hasOutputImport = true;

    return mode === 'inject'
      ? t.importDeclaration(
          [t.importSpecifier(t.identifier('_$i'), t.identifier('injectCSS'))],
          t.stringLiteral('@tastyle/compiler/static/inject'),
        )
      : createCSSImport(cssFile ?? resolvedOutputPath, state);
  }

  /**
   * Adds what a file needs once, before its first call is compiled. At the end
   * of the file, a plugin for CommonJS can have renamed `_$i` already.
   */
  function prepareFile(path: NodePath, state: PluginState): void {
    if (state._fileAddedCSS) return;
    state._fileAddedCSS = true;

    const program = path.scope.getProgramParent().path as NodePath<t.Program>;
    const isImport = (statement: NodePath) => statement.isImportDeclaration();

    // `tastyStatic` can come from a module that re-exports it. A file without
    // any import can be CommonJS, where one would break `module.exports`.
    if (mode === 'inject' || program.get('body').some(isImport)) {
      const outputImport = takeOutputImport(state);
      if (outputImport) program.unshiftContainer('body', outputImport);
    }

    program
      .get('body')
      .findLast(isImport)
      ?.insertAfter(
        configCSS.flatMap((css) =>
          css ? t.expressionStatement(createInjectCallAST(css)) : [],
        ),
      );
  }

  return {
    name: 'tasty-zero',

    pre(this: PluginState) {
      // Babel reuses this plugin instance across files, and another build,
      // `withTastyNext()` or `/zero` `configure()` may have replaced the
      // process-wide engine state in between.
      entry.config = reapplyZeroConfig(entry.config);
      setExtractorNamePrefix(
        sourceConfig.namePrefix ?? DEFAULT_ZERO_NAME_PREFIX,
      );

      this.sourcePath = this.filename ?? path.resolve('unknown.js');
      this.staticBase = {
        // The Vite plugin reads it: these files change what this one compiles to.
        files: (this.file.metadata.tastyBaseFiles = new Set<string>()),
        written: new WeakMap(),
        resolve: options.resolve,
        parse: createModuleParser(
          api,
          (this.file.opts as { parserOpts?: { plugins?: unknown[] } })
            .parserOpts?.plugins,
        ),
      };
      this._fileAddedCSS = false;
      this.hasOutputImport = false;
      this.selectorCalls = 0;
      this.cssWriter = cssFile
        ? new CSSWriter(cssFile, { devMode })
        : entry.writer;
      // The CSS of a file can't depend on which files are compiled before it.
      this.propertyOptions = {
        ...propertyOptions,
        graph:
          cssFile || mode === 'inject'
            ? createPropertyGraph(() => entry.configured.graph)
            : entry.graph,
      };
      // Extract source filename for devMode comments
      if (devMode && this.filename) {
        // Get relative path or just filename
        this.sourceFile = this.filename.split('/').pop() || this.filename;
      }
    },

    visitor: {
      Program: {
        exit(program: NodePath<t.Program>, state: PluginState) {
          if (!cssFile || state.cssWriter.size === 0) return;

          // After the other imports, so the bundler puts the rules of a module
          // after those of the modules it imports.
          const css = Buffer.from(state.cssWriter.getCSS());
          program.pushContainer(
            'body',
            createCSSImport(`${cssFile}?${css.toString('base64url')}`, state),
          );
        },
      },

      ImportDeclaration(
        nodePath: NodePath<t.ImportDeclaration>,
        state: PluginState,
      ) {
        const source = nodePath.node.source.value;

        // The name in version 3. Compiling it would hide that the app still
        // imports that version.
        if (source === '@tenphi/tasty/static') {
          throw nodePath.buildCodeFrameError(
            "[Tasty] '@tenphi/tasty/static' is Tasty 3, and this is the Babel plugin of Tasty 4. " +
              "Import tastyStatic from '@tastyle/compiler/static'.",
          );
        }

        const isEntry = source === '@tastyle/compiler/static';
        checkUses(nodePath, isEntry, state.sourcePath);
        if (!isEntry) return;

        const outputImport = takeOutputImport(state);
        if (outputImport) {
          nodePath.replaceWith(outputImport);
        } else {
          // Its names stay in the scope, where they lead to the calls below.
          nodePath.node.specifiers = [];
          nodePath.remove();
        }
      },

      ExportNamedDeclaration(nodePath: NodePath<t.ExportNamedDeclaration>) {
        const { source, specifiers } = nodePath.node;
        const isRenamed = specifiers.some(
          (specifier) =>
            t.isExportSpecifier(specifier) &&
            exportName(specifier.local) === 'tastyStatic' &&
            exportName(specifier.exported) !== 'tastyStatic',
        );

        if (source && isRenamed) {
          throw nodePath.buildCodeFrameError(
            '[Tasty] Re-export tastyStatic under its own name. The Babel plugin ' +
              'finds the calls in other files by it.',
          );
        }
      },

      // Transform tastyStatic() calls
      CallExpression(path: NodePath<t.CallExpression>, state: PluginState) {
        const site = scopeSite(path.scope, state.sourcePath);

        if (!isTastyStatic(path.node.callee, site)) return;

        prepareFile(path, state);

        const args = path.node.arguments.map(unwrap);

        if (args.length === 0) {
          throw path.buildCodeFrameError(
            'tastyStatic() requires at least one argument',
          );
        }

        const firstArg = args[0];

        if (t.isStringLiteral(firstArg)) {
          if (!firstArg.value.trim()) {
            throw path.buildCodeFrameError(
              "tastyStatic() got an empty selector. Write one, such as '.card'",
            );
          }

          // Selector mode: tastyStatic(selector, styles)
          handleSelectorMode(
            path,
            args,
            state,
            mode,
            config.normalized.keyframes,
            config.normalized.fontFaces,
            config.normalized.counterStyles,
            functionsForExtraction(config),
            config.normalized.recipes,
          );
        } else if (t.isObjectExpression(firstArg)) {
          // Styles mode: tastyStatic(styles)
          handleStylesMode(
            path,
            args,
            state.cssWriter,
            state,
            mode,
            config.normalized.keyframes,
            config.normalized.fontFaces,
            config.normalized.counterStyles,
            functionsForExtraction(config),
            config.normalized.recipes,
          );
        } else if (t.isIdentifier(firstArg) || t.isMemberExpression(firstArg)) {
          // Extension mode: tastyStatic(base, styles), tastyStatic(ns.base, styles)
          handleExtensionMode(
            path,
            args,
            state.cssWriter,
            state,
            mode,
            config.normalized.keyframes,
            config.normalized.fontFaces,
            config.normalized.counterStyles,
            functionsForExtraction(config),
            config.normalized.recipes,
          );
        } else {
          throw path.buildCodeFrameError(
            'tastyStatic() first argument must be an object (styles), ' +
              'identifier (base StaticStyle), or string (selector)',
          );
        }
      },
    },

    post(this: PluginState) {
      if (mode === 'inject') return;

      // Only write when this file contributed CSS (had tastyStatic calls).
      if (!cssFile && this._fileAddedCSS && this.cssWriter.size > 0) {
        this.cssWriter.write();
        if (injectImport) warnAboutEarlyRead(this, entry);
      }
    },
  };
});

export default plugin as TastyZeroBabelPlugin;

/** Babel tools that don't bundle. The CSS file is complete when they end. */
const NO_BUNDLER = /^(@babel\/|babel-jest$)/;

/**
 * Warns when a second file adds rules to a CSS file that the first one imports
 * already. A bundler reads that file only once, and mostly before the last file
 * is compiled, so the build has a part of the rules and no error.
 */
function warnAboutEarlyRead(state: PluginState, entry: WriterCacheEntry): void {
  entry.firstFile ??= state.sourcePath;
  if (entry.firstFile === state.sourcePath || entry.isEarlyReadReported) return;

  const { caller } = state.file.opts as { caller?: { name?: string } };
  if (NO_BUNDLER.test(caller?.name ?? '')) return;

  entry.isEarlyReadReported = true;
  console.warn(
    `[Tasty] The build can lose rules of tastyStatic(). A bundler can read ${entry.writer.getOutputPath()} before the last file is compiled. ` +
      "In Vite, use tastyVite() from '@tastyle/compiler/zero/vite' instead of the Babel plugin. " +
      "In another bundler, set `mode: 'inject'`. Or set `injectImport: false`, and load the CSS file with a <link>.",
  );
}

/** Syntax plugins chosen by each file's extension, not taken from another's */
const SYNTAX_PARSER_PLUGINS = new Set(['typescript', 'jsx', 'flow']);

/**
 * Parses the modules `tastyStatic(base, styles)` reads its base from: with
 * the transformed file's parser plugins (decorators and the like), and the
 * syntax plugins of each module's own extension.
 */
function createModuleParser(
  api: { parseSync: (code: string, options: object) => unknown },
  parserPlugins: unknown[] | undefined,
): StaticBaseContext['parse'] {
  const pluginName = (plugin: unknown) =>
    Array.isArray(plugin) ? plugin[0] : plugin;
  const shared = (parserPlugins ?? []).filter(
    (plugin) => !SYNTAX_PARSER_PLUGINS.has(pluginName(plugin)),
  );
  const flow = (parserPlugins ?? []).some(
    (plugin) => pluginName(plugin) === 'flow',
  );

  return (code, file) => {
    const ext = path.extname(file);
    const syntax = /^\.[cm]?ts$/.test(ext)
      ? ['typescript']
      : ext === '.tsx'
        ? ['typescript', 'jsx']
        : flow
          ? ['jsx', 'flow']
          : ['jsx'];
    const ast = api.parseSync(code, {
      filename: file,
      babelrc: false,
      configFile: false,
      sourceType: 'module',
      parserOpts: { plugins: [...shared, ...syntax] },
    });

    if (!ast) throw new Error('Babel returned no syntax tree');

    return ast as t.File;
  };
}

/**
 * Reports a use of an imported `tastyStatic` that is not a call. Only a call can
 * be compiled, and the import of the entry is gone then.
 */
function checkUses(
  declaration: NodePath<t.ImportDeclaration>,
  isEntry: boolean,
  file: string,
): void {
  for (const specifier of declaration.node.specifiers) {
    const isChecked = t.isImportSpecifier(specifier)
      ? exportName(specifier.imported) === 'tastyStatic'
      : isEntry;
    if (!isChecked) continue;

    const binding = declaration.scope.getBinding(specifier.local.name);

    for (const use of binding?.referencePaths ?? []) {
      const { parent } = use;
      const call = t.isMemberExpression(parent)
        ? use.parentPath!.parent
        : parent;
      const isCall =
        t.isCallExpression(call) &&
        isTastyStatic(call.callee, scopeSite(use.scope, file));
      // `T.StaticStyle`, `typeof tastyStatic`. In Babel 8, the first one is a
      // member expression after `extends` and `implements`.
      const isType =
        t.isTSEntityName(parent) ||
        t.isTSType(parent) ||
        /^TS(Class|Interface)/.test(call.type);
      // `export { tastyStatic }` of what another module re-exports. That import
      // stays, and the calls in other files are found by the name.
      const isReExport =
        !isEntry &&
        t.isExportSpecifier(parent) &&
        exportName(parent.exported) === 'tastyStatic';

      if (!isCall && !isType && !isReExport) {
        throw use.buildCodeFrameError(
          '[Tasty] tastyStatic can only be called. The Babel plugin compiles ' +
            'the calls and removes the import. To use it in other files, import ' +
            "it there from '@tastyle/compiler/static'.",
        );
      }
    }
  }
}

/** Reports an evaluation error at the value that has it. */
function failAtValue(path: NodePath): Fail {
  return (node, message) =>
    // What another plugin made has no place in the file.
    node.loc
      ? path.hub.buildError(node, message, SyntaxError)
      : path.buildCodeFrameError(message);
}

/**
 * Handle tastyStatic(styles) - returns StaticStyle object
 */
function handleStylesMode(
  path: NodePath<t.CallExpression>,
  args: t.Node[],
  cssWriter: CSSWriter,
  state: PluginState,
  mode: 'file' | 'inject',
  globalKeyframes?: Record<string, KeyframesSteps>,
  globalFontFace?: Record<string, FontFaceInput>,
  globalCounterStyle?: Record<string, CounterStyleDescriptors>,
  globalFunction?: Record<string, FunctionDefinition>,
  globalRecipes?: Record<string, RecipeStyles>,
): void {
  const stylesArg = args[0];

  if (!t.isObjectExpression(stylesArg)) {
    throw path.buildCodeFrameError(
      'tastyStatic(styles) argument must be a static object literal',
    );
  }

  // Evaluate styles object at build time
  const rawStyles = evaluateObjectExpression(
    stylesArg,
    failAtValue(path),
  ) as Styles;

  // Resolve recipes before extraction
  const styles = resolveRecipesWith(rawStyles, globalRecipes ?? null);

  // Extract @function rules. With the polyfill, the values below need them.
  const functions = extractFunctionsFromStyles(styles, globalFunction);

  // Extract keyframes (deduplicated by content)
  const { keyframes, nameMap } = extractKeyframesFromStyles(
    styles,
    globalKeyframes,
  );

  // Extract and add auto-inferred @property rules
  const properties = extractPropertiesFromStyles(styles, state.propertyOptions);

  // Extract @font-face rules
  const fontFaces = extractFontFaceFromStyles(styles, globalFontFace);

  // Extract @counter-style rules
  const counterStyles = extractCounterStyleFromStyles(
    styles,
    globalCounterStyle,
  );

  // Extract styles with chunking
  const chunks = extractChunks(styles, nameMap);

  const className =
    chunks.length > 0 ? chunks.map((c) => c.className).join(' ') : '';
  const staticStyleObject = createStaticStyleAST(className, styles);
  state.staticBase.written.set(staticStyleObject, rawStyles);

  if (mode === 'inject') {
    const allCSS = collectAllCSS(
      keyframes,
      properties,
      fontFaces,
      counterStyles,
      functions,
      chunks,
    );
    const injectCall = createInjectCallAST(allCSS);

    path.replaceWith(t.sequenceExpression([injectCall, staticStyleObject]));
  } else {
    writeCSSToWriter(
      cssWriter,
      keyframes,
      properties,
      fontFaces,
      counterStyles,
      functions,
      chunks,
      state.sourceFile,
    );
    path.replaceWith(staticStyleObject);
  }
}

/**
 * Handle tastyStatic(base, styles) - extends base with additional styles
 */
function handleExtensionMode(
  path: NodePath<t.CallExpression>,
  args: t.Node[],
  cssWriter: CSSWriter,
  state: PluginState,
  mode: 'file' | 'inject',
  globalKeyframes?: Record<string, KeyframesSteps>,
  globalFontFace?: Record<string, FontFaceInput>,
  globalCounterStyle?: Record<string, CounterStyleDescriptors>,
  globalFunction?: Record<string, FunctionDefinition>,
  globalRecipes?: Record<string, RecipeStyles>,
): void {
  if (args.length < 2) {
    throw path.buildCodeFrameError(
      'tastyStatic(base, styles) requires two arguments',
    );
  }

  const baseArg = args[0];
  const stylesArg = args[1];

  if (!t.isIdentifier(baseArg) && !t.isMemberExpression(baseArg)) {
    throw path.buildCodeFrameError(
      'tastyStatic(base, styles) first argument must be an identifier',
    );
  }

  if (!t.isObjectExpression(stylesArg)) {
    throw path.buildCodeFrameError(
      'tastyStatic(base, styles) second argument must be a static object literal',
    );
  }

  // Find the base through what its name refers to: a variable in scope, or
  // an import followed to the module that exports it.
  let baseStyles: Styles;

  try {
    baseStyles = resolveBaseStyles(
      baseArg,
      path.scope,
      state.sourcePath,
      state.staticBase,
    );
  } catch (error) {
    if (error instanceof StaticBaseError) {
      throw path.buildCodeFrameError(error.message);
    }

    throw error;
  }

  keepBaseImport(baseArg, path.scope);

  // Evaluate override styles
  const overrideStyles = evaluateObjectExpression(
    stylesArg,
    failAtValue(path),
  ) as Styles;

  // Merge styles using mergeStyles, then resolve recipes
  const rawStyles = mergeStyles(baseStyles, overrideStyles);
  const mergedStyles = resolveRecipesWith(rawStyles, globalRecipes ?? null);

  // Extract @function rules. With the polyfill, the values below need them.
  const functions = extractFunctionsFromStyles(mergedStyles, globalFunction);

  // Extract keyframes (deduplicated by content)
  const { keyframes, nameMap } = extractKeyframesFromStyles(
    mergedStyles,
    globalKeyframes,
  );

  // Extract auto-inferred @property rules
  const properties = extractPropertiesFromStyles(
    mergedStyles,
    state.propertyOptions,
  );

  // Extract @font-face rules
  const fontFaces = extractFontFaceFromStyles(mergedStyles, globalFontFace);

  // Extract @counter-style rules
  const counterStyles = extractCounterStyleFromStyles(
    mergedStyles,
    globalCounterStyle,
  );

  // Extract styles with chunking
  const chunks = extractChunks(mergedStyles, nameMap);

  const className =
    chunks.length > 0 ? chunks.map((c) => c.className).join(' ') : '';
  const staticStyleObject = createStaticStyleAST(className, mergedStyles);
  state.staticBase.written.set(staticStyleObject, rawStyles);

  if (mode === 'inject') {
    const allCSS = collectAllCSS(
      keyframes,
      properties,
      fontFaces,
      counterStyles,
      functions,
      chunks,
    );
    const injectCall = createInjectCallAST(allCSS);

    path.replaceWith(t.sequenceExpression([injectCall, staticStyleObject]));
  } else {
    writeCSSToWriter(
      cssWriter,
      keyframes,
      properties,
      fontFaces,
      counterStyles,
      functions,
      chunks,
      state.sourceFile,
    );
    path.replaceWith(staticStyleObject);
  }
}

/**
 * Imports the file of a base a second time, without names. The call was often
 * the only use of the first import, and TypeScript drops an import that has no
 * use. The app would lose the other rules of that file.
 */
function keepBaseImport(base: t.Node, scope: NodePath['scope']): void {
  const name = t.isMemberExpression(base) ? base.object : base;
  const binding = t.isIdentifier(name) && scope.getBinding(name.name);
  const declaration = binding && binding.path.parentPath;

  if (!declaration || !declaration.isImportDeclaration()) return;

  const { source } = declaration.node;
  const next = declaration.getNextSibling().node;
  const isKept =
    t.isImportDeclaration(next) &&
    next.specifiers.length === 0 &&
    next.source.value === source.value;

  if (!isKept) {
    declaration.insertAfter(
      t.importDeclaration([], t.stringLiteral(source.value)),
    );
  }
}

/**
 * Handle tastyStatic(selector, styles) - removes the call entirely
 */
function handleSelectorMode(
  path: NodePath<t.CallExpression>,
  args: t.Node[],
  state: PluginState,
  mode: 'file' | 'inject',
  globalKeyframes?: Record<string, KeyframesSteps>,
  globalFontFace?: Record<string, FontFaceInput>,
  globalCounterStyle?: Record<string, CounterStyleDescriptors>,
  globalFunction?: Record<string, FunctionDefinition>,
  globalRecipes?: Record<string, RecipeStyles>,
): void {
  if (args.length < 2) {
    throw path.buildCodeFrameError(
      'tastyStatic(selector, styles) requires two arguments',
    );
  }

  const selectorArg = args[0];
  const stylesArg = args[1];

  if (!t.isStringLiteral(selectorArg)) {
    throw path.buildCodeFrameError(
      'tastyStatic(selector, styles) first argument must be a string literal',
    );
  }

  if (!t.isObjectExpression(stylesArg)) {
    throw path.buildCodeFrameError(
      'tastyStatic(selector, styles) second argument must be a static object literal',
    );
  }

  const selector = selectorArg.value;
  const rawStyles = evaluateObjectExpression(
    stylesArg,
    failAtValue(path),
  ) as Styles;

  // Resolve recipes before extraction
  const styles = resolveRecipesWith(rawStyles, globalRecipes ?? null);

  // Extract @function rules. With the polyfill, the values below need them.
  const functions = extractFunctionsFromStyles(styles, globalFunction);

  // Extract keyframes (deduplicated by content)
  const { keyframes, nameMap } = extractKeyframesFromStyles(
    styles,
    globalKeyframes,
  );

  // Extract auto-inferred @property rules
  const properties = extractPropertiesFromStyles(
    styles,
    state.propertyOptions,
    selector,
  );

  // Extract @font-face rules
  const fontFaces = extractFontFaceFromStyles(styles, globalFontFace);

  // Extract @counter-style rules
  const counterStyles = extractCounterStyleFromStyles(
    styles,
    globalCounterStyle,
  );

  // Extract styles for selector; the keyframes above are emitted separately
  const selectorCSS = renderSelectorCSS(selector, styles, nameMap);

  if (mode === 'inject') {
    const cssParts: string[] = [];

    for (const kf of keyframes) cssParts.push(kf.css);
    for (const prop of properties) cssParts.push(prop.css);
    for (const ff of fontFaces) cssParts.push(ff.css);
    for (const cs of counterStyles) cssParts.push(cs.css);
    for (const fn of functions) cssParts.push(fn.css);
    cssParts.push(selectorCSS);

    const injectCall = createInjectCallAST(cssParts.join('\n'));

    const parent = path.parentPath;
    if (parent && t.isExpressionStatement(parent.node)) {
      parent.replaceWith(t.expressionStatement(injectCall));
    } else {
      path.replaceWith(injectCall);
    }
  } else {
    const { cssWriter, sourceFile, sourcePath } = state;

    writeCSSToWriter(
      cssWriter,
      keyframes,
      properties,
      fontFaces,
      counterStyles,
      functions,
      [],
      sourceFile,
    );
    // Many calls can have one selector. The key has the place of the call, so
    // that a call that you edit replaces its old rules in a dev server.
    cssWriter.add(
      `${sourcePath}:${state.selectorCalls++}:${selector}`,
      selectorCSS,
      sourceFile,
    );

    const parent = path.parentPath;
    if (parent && t.isExpressionStatement(parent.node)) {
      parent.remove();
    } else {
      path.replaceWith(t.identifier('undefined'));
    }
  }
}

/**
 * Collect all extracted CSS parts into a single string (for inject mode).
 */
function collectAllCSS(
  keyframes: ExtractedKeyframes[],
  properties: ExtractedProperty[],
  fontFaces: ExtractedFontFace[],
  counterStyles: ExtractedCounterStyle[],
  functions: ExtractedFunction[],
  chunks: ExtractedChunk[],
): string {
  const parts: string[] = [];

  for (const kf of keyframes) parts.push(kf.css);
  for (const prop of properties) parts.push(prop.css);
  for (const ff of fontFaces) parts.push(ff.css);
  for (const cs of counterStyles) parts.push(cs.css);
  for (const fn of functions) parts.push(fn.css);

  for (const chunk of chunks) parts.push(chunk.css);

  return parts.join('\n');
}

/**
 * Write all extracted CSS parts to a CSSWriter (for file mode).
 */
function writeCSSToWriter(
  cssWriter: CSSWriter,
  keyframes: ExtractedKeyframes[],
  properties: ExtractedProperty[],
  fontFaces: ExtractedFontFace[],
  counterStyles: ExtractedCounterStyle[],
  functions: ExtractedFunction[],
  chunks: ExtractedChunk[],
  sourceFile?: string,
): void {
  for (const kf of keyframes) {
    cssWriter.add(kf.css, kf.css, sourceFile);
  }
  for (const { css } of properties) {
    cssWriter.add(css, css, sourceFile);
  }
  for (const ff of fontFaces) {
    cssWriter.add(ff.css, ff.css, sourceFile);
  }
  for (const cs of counterStyles) {
    cssWriter.add(cs.css, cs.css, sourceFile);
  }
  for (const fn of functions) {
    cssWriter.add(fn.css, fn.css, sourceFile);
  }

  for (const chunk of chunks) {
    cssWriter.add(chunk.className, chunk.css, sourceFile);
  }
}

/**
 * Create the import of a CSS file, relative to the module that is compiled.
 */
function createCSSImport(
  cssPath: string,
  state: PluginState,
): t.ImportDeclaration {
  let importPath = cssPath;

  if (state.filename) {
    importPath = path
      .relative(path.dirname(state.filename), cssPath)
      .replaceAll(path.sep, '/');

    if (!importPath.startsWith('.')) {
      importPath = './' + importPath;
    }
  }

  return t.importDeclaration([], t.stringLiteral(importPath));
}

/**
 * Create an `_$i(css)` call expression AST node for inject mode.
 */
function createInjectCallAST(css: string): t.CallExpression {
  return t.callExpression(t.identifier('_$i'), [t.stringLiteral(css)]);
}

/**
 * Create a StaticStyle object AST node
 */
function createStaticStyleAST(
  className: string,
  styles: Styles,
): t.ObjectExpression {
  return t.objectExpression([
    t.objectProperty(t.identifier('className'), t.stringLiteral(className)),
    t.objectProperty(t.identifier('styles'), valueToAST(styles)),
    t.objectMethod(
      'method',
      t.identifier('toString'),
      [],
      t.blockStatement([
        t.returnStatement(
          t.memberExpression(t.thisExpression(), t.identifier('className')),
        ),
      ]),
    ),
  ]);
}

/**
 * Convert a JavaScript value to an AST node
 */
function valueToAST(value: unknown): t.Expression {
  if (value === null) {
    return t.nullLiteral();
  }
  if (value === undefined) {
    return t.identifier('undefined');
  }
  if (typeof value === 'string') {
    return t.stringLiteral(value);
  }
  if (typeof value === 'number') {
    // Babel 8's `numericLiteral` rejects negative and non-finite numbers.
    return t.valueToNode(value);
  }
  if (typeof value === 'boolean') {
    return t.booleanLiteral(value);
  }
  if (Array.isArray(value)) {
    return t.arrayExpression(value.map(valueToAST));
  }
  if (typeof value === 'object') {
    const properties = Object.entries(value).map(([key, val]) =>
      t.objectProperty(
        /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key)
          ? t.identifier(key)
          : t.stringLiteral(key),
        valueToAST(val),
      ),
    );
    return t.objectExpression(properties);
  }
  // Fallback for unsupported types
  return t.identifier('undefined');
}

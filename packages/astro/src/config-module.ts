import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Loads the module of the option `config`. */
export const CONFIG_MODULE = 'virtual:@tastyle/astro/config';
/** The middleware, which loads that module first. */
export const CONFIG_MIDDLEWARE = 'virtual:@tastyle/astro/middleware';

interface PluginContext {
  resolve(
    source: string,
    importer: string,
    options: object,
  ): Promise<{ id: string } | null>;
  getModuleInfo(id: string): ModuleInfo | null;
}

interface ModuleInfo {
  id: string;
  moduleSideEffects: unknown;
}

/** The Vite plugin that makes these two modules. */
export function createConfigPlugin(options: {
  config: string | URL;
  /** The entry of the middleware. */
  middleware: string;
  root: URL;
  srcDir: URL;
}) {
  const { config } = options;
  if (typeof config !== 'string' && !(config instanceof URL)) {
    throw new Error(
      '[Tasty] The option `config` of tastyIntegration() is the path of the module that calls configure(), not the configuration itself.',
    );
  }

  let path = typeof config === 'string' ? config : fileURLToPath(config);
  if (/^\.\.?\//.test(path)) path = join(fileURLToPath(options.root), path);
  const source = toImportPath(path);

  // The aliases of `tsconfig.json` are only for the files that it includes, so
  // the import comes from a file in the source folder. It doesn't have to exist.
  const importer = toImportPath(
    join(fileURLToPath(options.srcDir), 'tasty.ts'),
  );

  /** The module that `config` names. Each environment can have another one. */
  const configIds = new Set<string>();

  return {
    name: '@tastyle/astro/config',
    // Vite would resolve the import of the config by itself.
    enforce: 'pre' as const,

    async resolveId(
      this: PluginContext,
      id: string,
      from: string | undefined,
      resolveOptions: object,
    ) {
      if (id === CONFIG_MODULE || id === CONFIG_MIDDLEWARE) return `\0${id}`;
      if (from !== `\0${CONFIG_MODULE}`) return;

      const found = await this.resolve(source, importer, resolveOptions);
      if (!found) {
        throw new Error(
          `[Tasty] tastyIntegration() can't find the module in its option \`config\`: "${String(config)}". Write a path from the root of the project, such as "./src/tasty-config.ts", an alias, or the name of a package.`,
        );
      }
      configIds.add(found.id);
      keep(this.getModuleInfo(found.id));
      return found;
    },

    moduleParsed(module: ModuleInfo) {
      if (configIds.has(module.id)) keep(module);
    },

    load(id: string) {
      switch (id) {
        case `\0${CONFIG_MODULE}`:
          return `import ${JSON.stringify(source)};`;
        case `\0${CONFIG_MIDDLEWARE}`:
          return `import "${CONFIG_MODULE}";\nexport { onRequest } from "${options.middleware}";`;
        default:
          return undefined;
      }
    },
  };
}

/**
 * Nothing takes a name from the config, so a build would leave it out when its
 * package has `sideEffects: false`. The result of `resolveId` is too late when
 * the module is there already: because an island imports it, or because Vite 6
 * loads it while it resolves the name of a package.
 */
function keep(module: ModuleInfo | null) {
  if (module) module.moduleSideEffects = true;
}

/** Windows has backslashes in its paths, and an import has none. */
function toImportPath(path: string): string {
  return path.replaceAll('\\', '/');
}

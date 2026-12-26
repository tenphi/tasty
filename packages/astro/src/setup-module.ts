import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Loads the module of the option `setup`. */
export const SETUP_MODULE = 'virtual:@tastyle/astro/setup';
/** The middleware, which loads that module first. */
export const SETUP_MIDDLEWARE = 'virtual:@tastyle/astro/middleware';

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
export function createSetupPlugin(options: {
  setup: string | URL;
  /** The entry of the middleware. */
  middleware: string;
  root: URL;
  srcDir: URL;
}) {
  const { setup } = options;
  if (typeof setup !== 'string' && !(setup instanceof URL)) {
    throw new Error(
      '[Tasty] The option `setup` of tastyIntegration() is the path of the module that calls configure(), not the configuration itself.',
    );
  }

  let path = typeof setup === 'string' ? setup : fileURLToPath(setup);
  if (/^\.\.?\//.test(path)) path = join(fileURLToPath(options.root), path);
  const source = toImportPath(path);

  // The aliases of `tsconfig.json` are only for the files that it includes, so
  // the import comes from a file in the source folder. It doesn't have to exist.
  const importer = toImportPath(
    join(fileURLToPath(options.srcDir), 'tasty.ts'),
  );

  /** The module that `setup` names. Each environment can have another one. */
  const setupIds = new Set<string>();

  return {
    name: '@tastyle/astro/setup',
    // Vite would resolve the import of the module by itself.
    enforce: 'pre' as const,

    async resolveId(
      this: PluginContext,
      id: string,
      from: string | undefined,
      resolveOptions: object,
    ) {
      if (id === SETUP_MODULE || id === SETUP_MIDDLEWARE) return `\0${id}`;
      if (from !== `\0${SETUP_MODULE}`) return;

      const found = await this.resolve(source, importer, resolveOptions);
      if (!found) {
        throw new Error(
          `[Tasty] tastyIntegration() can't find the module in its option \`setup\`: "${String(setup)}". Write a path from the root of the project, such as "./src/tasty-config.ts", an alias, or the name of a package.`,
        );
      }
      setupIds.add(found.id);
      keep(this.getModuleInfo(found.id));
      return found;
    },

    moduleParsed(module: ModuleInfo) {
      if (setupIds.has(module.id)) keep(module);
    },

    load(id: string) {
      switch (id) {
        case `\0${SETUP_MODULE}`:
          return `import ${JSON.stringify(source)};`;
        case `\0${SETUP_MIDDLEWARE}`:
          return `import "${SETUP_MODULE}";\nexport { onRequest } from "${options.middleware}";`;
        default:
          return undefined;
      }
    },
  };
}

/**
 * Nothing imports a name from the module, so a build would leave it out when its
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

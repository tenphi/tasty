import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { resolveImport } from './module-resolver';

/** Writes `files` into a new temporary folder; returns its real path. */
function createProject(files: Record<string, string>): string {
  const dir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'tasty-resolver-')),
  );

  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);

    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }

  return dir;
}

const json = (value: unknown) => JSON.stringify(value, null, 2);

describe('resolveImport', () => {
  const dirs: string[] = [];

  function project(files: Record<string, string>): string {
    const dir = createProject(files);
    dirs.push(dir);
    return dir;
  }

  afterEach(() => {
    for (const dir of dirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  describe('paths', () => {
    it('adds a source extension, prefers TypeScript, and finds index files', () => {
      const dir = project({
        'src/card.ts': '',
        'src/card.js': '',
        'src/button/index.tsx': '',
        'src/page.ts': '',
      });
      const importer = path.join(dir, 'src/page.ts');

      expect(resolveImport('./card', importer)).toBe(
        path.join(dir, 'src/card.ts'),
      );
      expect(resolveImport('./button', importer)).toBe(
        path.join(dir, 'src/button/index.tsx'),
      );
      expect(resolveImport('../src/card.js', importer)).toBe(
        path.join(dir, 'src/card.js'),
      );
      expect(resolveImport(path.join(dir, 'src/card'), importer)).toBe(
        path.join(dir, 'src/card.ts'),
      );
    });

    it('finds the .ts file a .js import names, as TypeScript ESM writes it', () => {
      const dir = project({ 'src/card.ts': '', 'src/menu.tsx': '' });
      const importer = path.join(dir, 'src/page.ts');

      expect(resolveImport('./card.js', importer)).toBe(
        path.join(dir, 'src/card.ts'),
      );
      expect(resolveImport('./menu.jsx', importer)).toBe(
        path.join(dir, 'src/menu.tsx'),
      );
    });

    it('skips declaration files', () => {
      const dir = project({ 'src/card.d.ts': '' });

      expect(resolveImport('./card', path.join(dir, 'src/page.ts'))).toBe(null);
    });
  });

  describe('tsconfig.json', () => {
    it('follows paths from a config it extends, with comments and trailing commas', () => {
      const dir = project({
        'tsconfig.json': `{
          // The app's config
          "extends": "./tsconfig.base.json",
          "compilerOptions": { "strict": true, /* trailing comma */ },
        }`,
        'tsconfig.base.json': json({
          compilerOptions: {
            paths: { '@/*': ['./src/*'], theme: ['./theme/index.ts'] },
          },
        }),
        'src/components/card.ts': '',
        'theme/index.ts': '',
      });
      const importer = path.join(dir, 'src/pages/home.tsx');

      expect(resolveImport('@/components/card', importer)).toBe(
        path.join(dir, 'src/components/card.ts'),
      );
      expect(resolveImport('theme', importer)).toBe(
        path.join(dir, 'theme/index.ts'),
      );
    });

    it('resolves paths from baseUrl, and bare names from baseUrl alone', () => {
      const dir = project({
        'tsconfig.json': json({
          compilerOptions: { baseUrl: 'src', paths: { '~/*': ['*'] } },
        }),
        'src/components/card.ts': '',
      });
      const importer = path.join(dir, 'src/pages/home.ts');
      const card = path.join(dir, 'src/components/card.ts');

      expect(resolveImport('~/components/card', importer)).toBe(card);
      expect(resolveImport('components/card', importer)).toBe(card);
    });

    it('prefers the pattern with the longest prefix', () => {
      const dir = project({
        'tsconfig.json': json({
          compilerOptions: {
            paths: { '@/*': ['./src/*'], '@/ui/*': ['./ui/*'] },
          },
        }),
        'src/ui/card.ts': '',
        'ui/card.ts': '',
      });

      expect(resolveImport('@/ui/card', path.join(dir, 'app.ts'))).toBe(
        path.join(dir, 'ui/card.ts'),
      );
    });

    it('reads the configs a solution-style tsconfig.json references', () => {
      const dir = project({
        'tsconfig.json': json({
          files: [],
          references: [
            { path: './tsconfig.node.json' },
            { path: './tsconfig.app.json' },
          ],
        }),
        'tsconfig.node.json': json({ compilerOptions: {} }),
        'tsconfig.app.json': json({
          compilerOptions: { paths: { '@/*': ['./src/*'] } },
        }),
        'src/card.ts': '',
      });

      expect(resolveImport('@/card', path.join(dir, 'src/app.tsx'))).toBe(
        path.join(dir, 'src/card.ts'),
      );
    });

    it('extends a config from a package and substitutes ${configDir}', () => {
      const dir = project({
        'tsconfig.json': json({ extends: '@acme/tsconfig/base.json' }),
        'node_modules/@acme/tsconfig/package.json': json({
          name: '@acme/tsconfig',
        }),
        'node_modules/@acme/tsconfig/base.json': json({
          compilerOptions: { paths: { '@/*': ['${configDir}/src/*'] } },
        }),
        'src/card.ts': '',
      });

      expect(resolveImport('@/card', path.join(dir, 'src/app.ts'))).toBe(
        path.join(dir, 'src/card.ts'),
      );
    });

    it('reads jsconfig.json when there is no tsconfig.json', () => {
      const dir = project({
        'jsconfig.json': json({
          compilerOptions: { paths: { '@/*': ['./src/*'] } },
        }),
        'src/card.js': '',
      });

      expect(resolveImport('@/card', path.join(dir, 'src/app.jsx'))).toBe(
        path.join(dir, 'src/card.js'),
      );
    });
  });

  describe('packages', () => {
    it('follows exports by condition, skipping types and preferring import', () => {
      const dir = project({
        'node_modules/ui/package.json': json({
          name: 'ui',
          exports: {
            '.': {
              types: './dist/index.d.ts',
              require: './dist/index.cjs',
              import: './dist/index.js',
            },
            './styles/*': './src/styles/*.ts',
            './internal/*': null,
          },
        }),
        'node_modules/ui/dist/index.d.ts': '',
        'node_modules/ui/dist/index.cjs': '',
        'node_modules/ui/dist/index.js': '',
        'node_modules/ui/src/styles/card.ts': '',
        'node_modules/ui/internal/x.ts': '',
      });
      const importer = path.join(dir, 'src/app.ts');
      const ui = path.join(dir, 'node_modules/ui');

      expect(resolveImport('ui', importer)).toBe(
        path.join(ui, 'dist/index.js'),
      );
      expect(resolveImport('ui/styles/card', importer)).toBe(
        path.join(ui, 'src/styles/card.ts'),
      );
      expect(resolveImport('ui/internal/x', importer)).toBe(null);
      expect(resolveImport('ui/missing', importer)).toBe(null);
    });

    it('falls back to the require condition, and to module, main or index', () => {
      const dir = project({
        'node_modules/cjs-only/package.json': json({
          exports: { require: './index.cjs' },
        }),
        'node_modules/cjs-only/index.cjs': '',
        'node_modules/@acme/legacy/package.json': json({
          main: './lib/main.js',
          module: './lib/module.js',
        }),
        'node_modules/@acme/legacy/lib/module.js': '',
        'node_modules/@acme/legacy/lib/main.js': '',
        'node_modules/@acme/legacy/lib/card.js': '',
        'node_modules/bare/index.js': '',
      });
      const importer = path.join(dir, 'src/app.ts');
      const modules = path.join(dir, 'node_modules');

      expect(resolveImport('cjs-only', importer)).toBe(
        path.join(modules, 'cjs-only/index.cjs'),
      );
      expect(resolveImport('@acme/legacy', importer)).toBe(
        path.join(modules, '@acme/legacy/lib/module.js'),
      );
      expect(resolveImport('@acme/legacy/lib/card', importer)).toBe(
        path.join(modules, '@acme/legacy/lib/card.js'),
      );
      expect(resolveImport('bare', importer)).toBe(
        path.join(modules, 'bare/index.js'),
      );
    });

    it('resolves a symlinked workspace package to its real files', () => {
      const dir = project({
        'packages/ui/package.json': json({
          name: '@acme/ui',
          exports: { '.': './src/index.ts' },
        }),
        'packages/ui/src/index.ts': '',
        'apps/web/src/app.ts': '',
      });

      fs.mkdirSync(path.join(dir, 'apps/web/node_modules/@acme'), {
        recursive: true,
      });
      fs.symlinkSync(
        path.join(dir, 'packages/ui'),
        path.join(dir, 'apps/web/node_modules/@acme/ui'),
        'dir',
      );

      expect(
        resolveImport('@acme/ui', path.join(dir, 'apps/web/src/app.ts')),
      ).toBe(path.join(dir, 'packages/ui/src/index.ts'));
    });

    it('resolves a package importing itself by name', () => {
      const dir = project({
        'package.json': json({
          name: 'my-ui',
          exports: { './styles': './src/styles.ts' },
        }),
        'src/styles.ts': '',
      });

      expect(resolveImport('my-ui/styles', path.join(dir, 'src/a.ts'))).toBe(
        path.join(dir, 'src/styles.ts'),
      );
    });

    it('follows package.json imports', () => {
      const dir = project({
        'package.json': json({
          imports: {
            '#styles/*': { types: './src/*.d.ts', default: './src/*.ts' },
            '#ui': 'ui',
          },
        }),
        'src/card.ts': '',
        'node_modules/ui/index.js': '',
      });
      const importer = path.join(dir, 'src/app.ts');

      expect(resolveImport('#styles/card', importer)).toBe(
        path.join(dir, 'src/card.ts'),
      );
      expect(resolveImport('#ui', importer)).toBe(
        path.join(dir, 'node_modules/ui/index.js'),
      );
    });

    it('follows tsconfig paths that start with #, before the imports', () => {
      const dir = project({
        'tsconfig.json': json({
          compilerOptions: { paths: { '#/*': ['./src/*'] } },
        }),
        'package.json': json({
          imports: { '#/*': './dist/*.js', '#ui': './src/ui.ts' },
        }),
        'src/card.ts': '',
        'src/ui.ts': '',
        'dist/card.js': '',
      });
      const importer = path.join(dir, 'src/app.ts');

      expect(resolveImport('#/card', importer)).toBe(
        path.join(dir, 'src/card.ts'),
      );
      expect(resolveImport('#ui', importer)).toBe(path.join(dir, 'src/ui.ts'));
    });

    it('leaves path aliases to the project, not to files in node_modules', () => {
      const dir = project({
        'tsconfig.json': json({
          compilerOptions: { paths: { '@/*': ['./src/*'] } },
        }),
        'src/card.ts': '',
      });

      expect(
        resolveImport('@/card', path.join(dir, 'node_modules/ui/index.js')),
      ).toBe(null);
    });
  });

  describe('the resolve option', () => {
    it('is asked first, with paths relative to the importer', () => {
      const dir = project({ 'src/card.ts': '', 'lib/card.ts': '' });
      const importer = path.join(dir, 'src/app.ts');
      const resolve = (source: string) =>
        source.startsWith('~/') ? `../lib/${source.slice(2)}` : null;

      expect(resolveImport('~/card', importer, resolve)).toBe(
        path.join(dir, 'lib/card.ts'),
      );
      expect(resolveImport('./card', importer, resolve)).toBe(
        path.join(dir, 'src/card.ts'),
      );
    });

    it('throws when it maps to something that is not a file', () => {
      const dir = project({});

      expect(() =>
        resolveImport('~/card', path.join(dir, 'app.ts'), () => '/nowhere/x'),
      ).toThrow(
        "The `resolve` option mapped '~/card' to '/nowhere/x', which is not a file.",
      );
    });
  });
});

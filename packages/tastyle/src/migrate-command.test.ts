/**
 * `tastyle migrate` on whole projects, each in a git repository of its own.
 * `migrate.test.ts` has the rules for the code in a file.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const ROOT = join(__dirname, '..');
const BIN = join(ROOT, 'bin/tasty.mjs');
const { version } = JSON.parse(
  readFileSync(join(ROOT, 'package.json'), 'utf8'),
);
/** On CI, a missing build fails these tests instead of skipping them. */
const runBuilt =
  Boolean(process.env.CI) || existsSync(join(ROOT, '../core/dist/index.js'));

type Files = Record<string, string | object>;

const APP = `import { tasty } from '@tenphi/tasty';
export const Card = tasty({
  styles: { fill: { '': '#surface', hovered: '#text' } },
});
`;
/** The end of every report. */
const GUIDE = `This report can't show every change of Tasty 4, such as a state key that your code makes when it runs. Read the guide: https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/migration-v4.md\n`;
const APP_V4 = `import { tasty } from '@tastyle/react';
export const Card = tasty({
  styles: { fill: { _: '#surface', hovered: '#text' } },
});
`;

describe.runIf(runBuilt)('tastyle migrate', () => {
  let root: string;

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'tasty-migrate-')));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const git = (...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=a', '-c', 'user.email=a@b.c', ...args],
      { cwd: root, encoding: 'utf8' },
    );
  const commit = () => {
    git('add', '-A');
    git('commit', '-qm', 'a', '--no-gpg-sign');
  };
  const read = (path: string) => readFileSync(join(root, path), 'utf8');

  function write(files: Files) {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(
        join(root, path),
        typeof content === 'string'
          ? content
          : `${JSON.stringify(content, null, 2)}\n`,
      );
    }
  }

  /** A committed project, with a dependency that says it is installed. */
  function project(files: Files) {
    write({
      '.gitignore': 'node_modules\n',
      'node_modules/react/package.json': { name: 'react', version: '19.3.0' },
      ...files,
    });
    git('init', '-q');
    commit();
  }

  const run = (...args: string[]) =>
    spawnSync(process.execPath, [BIN, 'migrate', ...args], {
      cwd: root,
      encoding: 'utf8',
    });

  function migrate(...args: string[]) {
    const { status, stdout, stderr } = run(...args);
    return { status, output: stdout + stderr };
  }

  const manifest = (dependencies: object, rest: object = {}) => ({
    name: 'app',
    dependencies: { react: '^19.0.0', ...dependencies },
    ...rest,
  });

  it('moves an app, and says only what is left to do', () => {
    project({
      'package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'package-lock.json': '{}',
      'src/Card.tsx': APP,
    });
    expect(migrate()).toEqual({
      status: 0,
      output: `Changed 2 files: 1 default ('' to _), 0 floors (_ to __), and the names of the packages.

Next: npm install, then run your formatter, the type check, the linter with its fixes, and the tests. Class names in snapshots change.

${GUIDE}`,
    });
    expect(read('src/Card.tsx')).toBe(APP_V4);
    expect(JSON.parse(read('package.json')).dependencies).toEqual({
      react: '^19.0.0',
      '@tastyle/react': `^${version}`,
    });
  });

  it('adds parentheses to states, and knows the constants of other files', () => {
    const states = `export const LIT = 'hovered | focused';\n`;
    const map = (lit: string, any: string) =>
      `{ _: '#surface', [\`${lit} & big\`]: '#text', '${any} & c': '#dark' }`;
    const card = (map: string) =>
      `import { LIT } from './states';\n${APP.replace(/\{ '': .*? \}/, () => map)}`;
    project({
      'package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'src/states.ts': states,
      'src/Card.tsx': card(
        map('${LIT}', 'a | b').replace("_: '#surface'", "'': '#surface'"),
      ),
    });
    const { status, output } = migrate();
    expect(status).toBe(0);
    expect(output).toContain(
      "Changed 2 files: 1 default ('' to _), 0 floors (_ to __), parentheses in 2 states, and the names of the packages.\n",
    );
    expect(output).toMatch(
      /\nParentheses added \(2\), because & is read before \|.*:\n +src\/Card\.tsx:4 .*\n +src\/Card\.tsx:4 /,
    );
    expect(read('src/Card.tsx')).toBe(
      card(map('(${LIT})', '(a | b)')).replace(
        '@tenphi/tasty',
        '@tastyle/react',
      ),
    );
    expect(read('src/states.ts')).toBe(states);
  });

  it('rewrites styles, and tells those from the ones to change by hand', () => {
    const card = (styles: string) => `import { tasty } from '@tenphi/tasty';
export const Card = tasty({
  styles: {
    ${styles}
  },
});
`;
    project({
      'package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      // `wide` has states for a style of `card`, and no default of its own.
      'src/theme.ts': `configure({ recipes: {
  card: { padding: { '': '1x', big: '2x' } },
  wide: { padding: { wide: '4x' } },
} });\n`,
      'src/Card.tsx': card(`recipe: 'card wide',
    scrollbar: 'styled',
    transition:
      'opacity ease-in 0.2s',
    border: LINE,`),
      'src/Other.tsx': card(`recipe: 'wide card / wide',`),
    });
    const { output } = migrate();
    const parts = output.split('\n\n');
    expect(parts[0]).toBe(
      "Changed 4 files: 1 default ('' to _), 0 floors (_ to __), 2 styles, and the names of the packages.",
    );
    expect(parts.slice(1, -2)).toEqual([
      'Rewritten, so that the CSS stays (1), though it may not be what you meant:',
      expect.stringMatching(
        /^ {2}In transition, .*\n {4}src\/Card\.tsx:7 {2}transition: 'opacity ease-in 0\.2s' → 'opacity \(\$opacity-transition, \$transition\) ease-in 0\.2s'$/,
      ),
      'Change by hand (2):',
      expect.stringMatching(
        /^ {2}This value of border .*\n {4}src\/Card\.tsx:8 {2}LINE,$/,
      ),
      expect.stringMatching(
        /^ {2}In a list of recipes, .*\n {4}src\/Card\.tsx:4 {2}'card wide',$/,
      ),
    ]);
    expect(read('src/Card.tsx')).toContain("scrollbar: 'thin',");
  });

  it('changes the files that tasty.config extends, and no others', () => {
    const base = { requires: '^1.20.0', funcs: ['a'] };
    project({
      'package.json': { name: 'root' },
      'app/package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'app/src/Card.tsx': APP,
      'app/tasty.config.ts': `export default { extends: './config/lint.json' };`,
      'app/config/lint.json': { ...base, extends: '@acme/lint/base' },
      'lint/package.json': { name: '@acme/lint' },
      'lint/base.json': base,
      'lint/tasty.config.json': base,
      // Next to the folder of a config that extends nothing
      'lint.json': base,
    });
    expect(migrate()).toMatchObject({ status: 0 });
    const moved = { requires: '>=4.0.0', functions: ['a'] };
    expect(JSON.parse(read('app/config/lint.json'))).toEqual({
      ...moved,
      extends: '@acme/lint/base',
    });
    expect(JSON.parse(read('lint/base.json'))).toEqual(moved);
    expect(JSON.parse(read('lint/tasty.config.json'))).toEqual(moved);
    expect(JSON.parse(read('lint.json'))).toEqual(base);

    commit();
    expect(migrate()).toMatchObject({ status: 2 });
  });

  it('refuses a second run, with every reason', () => {
    project({
      'package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'src/Card.tsx': APP,
    });
    migrate();
    const second = migrate();
    expect(second.status).toBe(2);
    expect(second.output).toContain(
      '  .: package.json lists the @tastyle packages\n',
    );
    expect(second.output).toContain(
      "  .: src/Card.tsx:3 has the state key _, and no file has ''\n",
    );
    expect(second.output).toContain(
      'There are uncommitted changes: package.json, src/Card.tsx.',
    );
    expect(read('src/Card.tsx')).toBe(APP_V4);

    commit();
    // A report goes to stdout, so a refused run has none.
    expect(run()).toMatchObject({
      status: 2,
      stdout: '',
      stderr: expect.stringMatching(/^tastyle: nothing was changed\.\n/),
    });
    expect(migrate('--dry-run')).toMatchObject({ status: 2 });
    expect(migrate('--force')).toMatchObject({ status: 0 });
    expect(read('src/Card.tsx')).toContain('__:');
  });

  /** An app of Tasty 4 whose code has one map of Tasty 3, or of no Tasty. */
  const MIXED = `${APP_V4}const names = { width: { '': 'Any', '@me': 'Mine' } };\n`;

  it('refuses code that imports Tasty 4', () => {
    project({
      'package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'src/Card.tsx': MIXED,
    });
    expect(migrate()).toMatchObject({
      status: 2,
      output: expect.stringContaining('.: src/Card.tsx:1 imports Tasty 4\n'),
    });
  });

  it('refuses an app of Tasty 4 that still has the old ESLint plugin', () => {
    project({
      'package.json': manifest({
        '@tastyle/react': '^4.0.0',
        '@tenphi/eslint-plugin-tasty': '^1.28.0',
      }),
      'src/Card.tsx': MIXED.replace('@tastyle/react', './tasty'),
    });
    expect(migrate()).toMatchObject({
      status: 2,
      output: expect.stringContaining(
        '.: package.json lists the @tastyle packages\n',
      ),
    });
  });

  it('refuses an app whose UI library is built on Tasty 4', () => {
    project({
      'package.json': manifest({ '@acme/ui': '^3.0.0' }),
      'node_modules/@acme/ui/package.json': {
        name: '@acme/ui',
        version: '3.0.0',
        dependencies: { '@tastyle/react': '^4.0.0' },
      },
      'src/App.tsx': MIXED.replace('@tastyle/react', '@acme/ui'),
    });
    expect(migrate()).toMatchObject({
      status: 2,
      output: expect.stringContaining('.: @acme/ui is built on Tasty 4\n'),
    });
  });

  it('moves an app that got Tasty 4 next to Tasty 3 first', () => {
    project({
      'package.json': manifest({
        '@tastyle/react': '^4.0.0',
        '@tenphi/tasty': '^3.27.1',
      }),
      'src/Card.tsx': APP,
    });
    expect(migrate()).toMatchObject({ status: 0 });
    expect(read('src/Card.tsx')).toBe(APP_V4);
    expect(JSON.parse(read('package.json')).dependencies).toEqual({
      react: '^19.0.0',
      '@tastyle/react': '^4.0.0',
    });
  });

  it('refuses the state key __', () => {
    project({
      'package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'a.ts': `export const styles = { width: { __: 1, '': 2 } };\n`,
    });
    expect(migrate()).toMatchObject({
      status: 2,
      output: expect.stringContaining('.: a.ts:1 has the state key __\n'),
    });
  });

  it('refuses uncommitted changes, except to show what it would do', () => {
    project({
      'package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'src/Card.tsx': APP,
    });
    write({ 'src/New.tsx': APP });
    expect(migrate()).toMatchObject({
      status: 2,
      output: expect.stringContaining('uncommitted changes: src/New.tsx. '),
    });
    expect(migrate('--dry-run')).toEqual({
      status: 0,
      output: `Would change 3 files: 2 defaults ('' to _), 0 floors (_ to __), and the names of the packages.

Next: run it without --dry-run.

${GUIDE}`,
    });
    expect(read('src/New.tsx')).toBe(APP);
    expect(migrate('--force')).toMatchObject({ status: 0 });
    expect(read('src/New.tsx')).toBe(APP_V4);
  });

  it('runs next to the empty file that its report goes to', () => {
    project({
      'package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'src/Card.tsx': APP,
    });
    // The shell makes it first: tastyle migrate > report.txt
    write({ 'report.txt': '' });
    expect(migrate()).toMatchObject({ status: 0 });
  });

  it('refuses when nothing is installed', () => {
    project({
      'package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'src/Card.tsx': APP,
    });
    rmSync(join(root, 'node_modules'), { recursive: true });
    expect(migrate()).toMatchObject({
      status: 2,
      output: expect.stringContaining('The dependencies are not installed'),
    });
  });

  it("names the command for Yarn Plug'n'Play", () => {
    project({
      'web/package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'web/.pnp.cjs': '',
      'web/src/Card.tsx': APP,
    });
    rmSync(join(root, 'node_modules'), { recursive: true });
    expect(migrate('web')).toMatchObject({
      status: 2,
      output: expect.stringContaining('Run it with yarn dlx tastyle migrate.'),
    });
  });

  it('refuses a folder that git does not know', () => {
    expect(migrate()).toMatchObject({
      status: 2,
      output: expect.stringContaining('run git init and commit first'),
    });
    expect(migrate('nowhere')).toMatchObject({
      status: 2,
      output: expect.stringContaining('is not a folder'),
    });
  });

  it('works on an app whose UI library uses Tasty', () => {
    project({
      'package.json': manifest({ '@acme/ui': '^2.0.0' }),
      'node_modules/@acme/ui/package.json': {
        name: '@acme/ui',
        version: '2.1.0',
        dependencies: { '@tenphi/tasty': '^3.0.0' },
      },
      'src/App.jsx': `import { Card } from '@acme/ui';
export const App = () => <Card width={{ '': 1, big: 2, _: 3 }} />;
`,
    });
    const { status, output } = migrate();
    expect(status).toBe(0);
    expect(output).toContain(
      '  @acme/ui 2.1.0 is built on Tasty 3, and reads the styles you pass to it\n',
    );
    // Nothing names a package of Tasty 3 here.
    expect(output).toMatch(
      /^Changed 1 file: 1 default \('' to _\) and 1 floor \(_ to __\)\.\n/,
    );
    expect(output).toContain('Renamed from _ to __ (1).');
    expect(output).toContain('    src/App.jsx:2  width={{ … _: 3 }} />;\n');
    expect(read('src/App.jsx')).toContain('{{ _: 1, big: 2, __: 3 }}');
    expect(JSON.parse(read('package.json')).dependencies).toHaveProperty(
      '@acme/ui',
      '^2.0.0',
    );
  });

  it('says what to do when a UI library stays on Tasty 3', () => {
    project({
      'package.json': manifest({
        '@acme/ui': '^2.0.0',
        '@tenphi/tasty': '^3.27.1',
      }),
      'node_modules/@acme/ui/package.json': {
        name: '@acme/ui',
        version: '2.1.0',
        dependencies: { '@tenphi/tasty': '^3.0.0' },
      },
      'harnesspm.json': { trust: ['@tenphi/tasty'] },
      'src/App.jsx': `import { Card, CARD, useCard } from '@acme/ui';
import { tasty } from '@tenphi/tasty';
const Big = tasty(Card, { styles: { padding: { '': '1x' } } });
const Box = tasty({ styles: { padding: { '': '2x' } } });
const Low = tasty({ styles: { padding: { ...CARD.padding, '': '7x' } } });
const App = () => {
  useCard({ padding: { '': '3x' } });
  return (
    <Card gap={{ _: '4x' }} footer={<Box gap={{ '': '5x' }} />}>
      <Box gap={{ '': '6x' }} />
    </Card>
  );
};
`,
    });
    const { status, output } = migrate();
    expect(status).toBe(0);
    expect(output).toContain(
      'import tasty() from @tenphi/tasty where it extends one of its components',
    );
    expect(output).toContain(`spread one of its maps (4):
    src/App.jsx:3  padding: { '': '1x' } } });
    src/App.jsx:5  padding: { … '': '7x' } } });
    src/App.jsx:7  padding: { '': '3x' } });
    src/App.jsx:9  gap={{ _: '4x' }} footer={<Box gap={{ '': '5x' }} />}>

harnesspm takes one harness of each name`);
    expect(output).toContain(
      `add "exclude": ["@tenphi/eslint-plugin-tasty", "@tenphi/tasty"] to:\n  harnesspm.json\n`,
    );
  });

  it('writes the packages that the code of each package needs', () => {
    project({
      'package.json': { name: 'root', private: true },
      'pnpm-lock.yaml': '',
      'pnpm-workspace.yaml': `packages: [packages/*]
catalog:
  '@tenphi/tasty': ^3.27.1 # engine
  react: ^19.0.0
catalogs:
  lint:
    '@tenphi/eslint-plugin-tasty': 1.27.1
`,
      'packages/ui/package.json': manifest(
        {},
        {
          name: '@acme/ui',
          types: 'dist/index.d.ts',
          dependencies: {},
          peerDependencies: { '@tenphi/tasty': '>=3' },
          devDependencies: {
            '@tenphi/eslint-plugin-tasty': 'catalog:lint',
            '@tenphi/tasty': 'catalog:',
            react: 'catalog:',
          },
        },
      ),
      'packages/ui/src/Card.tsx': APP,
      'packages/ui/build.ts': `import plugin from '@tenphi/tasty/babel-plugin';\n`,
      'packages/site/package.json': manifest({
        '@acme/ui': 'workspace:*',
        '@tenphi/tasty': '3.27.1',
      }),
      'packages/site/astro.config.mjs': `import { tastyIntegration } from '@tenphi/tasty/ssr/astro';\n`,
      'packages/tools/package.json': manifest({}, { name: 'tools' }),
      'packages/tools/index.js': `export const names = { '': 'Default' };
export const registries = { '': 'npmjs.org', '@acme': 'npm.acme.dev' };\n`,
    });
    const { status, output } = migrate();
    expect(status).toBe(0);
    expect(output).toContain('Next: pnpm install, then');
    expect(output).not.toContain('built on Tasty 3');

    const ui = JSON.parse(read('packages/ui/package.json'));
    expect(ui.peerDependencies).toEqual({ '@tastyle/react': `^${version}` });
    expect(ui.devDependencies).toEqual({
      '@tastyle/compiler': 'catalog:',
      '@tastyle/eslint-plugin': 'catalog:lint',
      '@tastyle/react': 'catalog:',
      react: 'catalog:',
    });
    expect(JSON.parse(read('packages/site/package.json')).dependencies).toEqual(
      {
        react: '^19.0.0',
        '@acme/ui': 'workspace:*',
        '@tastyle/astro': version,
      },
    );
    const major = version.split('.')[0];
    expect(read('pnpm-workspace.yaml')).toBe(`packages: [packages/*]
catalog:
  '@tastyle/astro': ^${version}
  '@tastyle/compiler': ^${version}
  '@tastyle/react': ^${version} # engine
  react: ^19.0.0
catalogs:
  lint:
    '@tastyle/eslint-plugin': ^${major}.0.0
`);
    // A package without Tasty can still have styles for it.
    expect(read('packages/tools/index.js')).not.toContain('_');
    expect(output).toMatch(
      /Change by hand \(1\):\n\n.*\n {4}packages\/tools\/index\.js:2 {2}registries = /,
    );
  });

  it('finds the packages on Windows, where join() writes other paths than git', () => {
    project({
      'package.json': { name: 'root', private: true },
      'packages/ui/package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'packages/ui/Card.tsx': APP,
      'node_modules/@acme/ui/package.json': {
        name: '@acme/ui',
        peerDependencies: { '@tenphi/tasty': '^3.0.0' },
      },
      'packages/app/package.json': manifest({ '@acme/ui': '^2.0.0' }),
      'packages/app/Page.tsx': `import { Box } from '@acme/ui';
export const page = <Box fill={{ '': '#surface', hovered: '#text' }} />;
`,
    });
    const windows = `import path from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
const { isAbsolute, join, win32 } = path;
path.posix = { ...path };
path.join = (...parts) => (isAbsolute(parts[0]) ? join : win32.join)(...parts);
path.dirname = win32.dirname;
syncBuiltinESMExports();`;
    const { status, stderr } = spawnSync(
      process.execPath,
      [
        '--import',
        `data:text/javascript,${encodeURIComponent(windows)}`,
        BIN,
        'migrate',
      ],
      { cwd: root, encoding: 'utf8' },
    );
    expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
    expect(read('packages/ui/Card.tsx')).toBe(APP_V4);
    expect(read('packages/ui/package.json')).toContain('@tastyle/react');
    expect(read('packages/app/Page.tsx')).toContain("{ _: '#surface'");
  });

  describe('the compiler', () => {
    const COMPILER = { '@tastyle/compiler': `^${version}` };
    const REACT = { '@tastyle/react': `^${version}` };
    const NEXT_CONFIG = `import { withTastyZero } from '@tenphi/tasty/zero/next';\n`;

    it('goes where Tasty was', () => {
      project({
        'package.json': manifest(
          {},
          { devDependencies: { '@tenphi/tasty': '^3.27.1' } },
        ),
        'Card.tsx': APP,
        // Babel reads plugins from JSON too.
        '.babelrc': { plugins: ['@tenphi/tasty/babel-plugin'] },
      });
      expect(migrate()).toMatchObject({ status: 0 });
      expect(JSON.parse(read('package.json'))).toEqual(
        manifest({}, { devDependencies: { ...COMPILER, ...REACT } }),
      );
    });

    it('is a dependency of an app whose next.config imports it', () => {
      project({
        'package.json': manifest(
          {},
          { devDependencies: { '@tenphi/tasty': '^3.27.1' } },
        ),
        'Card.tsx': APP,
        'next.config.ts': NEXT_CONFIG,
      });
      expect(migrate()).toMatchObject({ status: 0 });
      expect(JSON.parse(read('package.json'))).toEqual(
        manifest(COMPILER, { devDependencies: REACT }),
      );
    });

    it.each([
      [
        'next to Tasty',
        `{ "dependencies": { "react": "^19.0.0", "@tenphi/tasty": "^3.27.1", "next": "15.3.0" } }`,
        `{ "dependencies": { "react": "^19.0.0", ENTRIES, "next": "15.3.0" } }`,
      ],
      [
        'from another list',
        `{ "dependencies": { "react": "^19.0.0", "next": "15.3.0" }, "devDependencies": { "@tenphi/tasty": "^3.27.1" } }`,
        `{ "dependencies": { COMPILER, "react": "^19.0.0", "next": "15.3.0" }, "devDependencies": { REACT } }`,
      ],
      [
        'after all others',
        `{ "dependencies": { "@acme/a": "1.0.0" }, "devDependencies": { "react": "^19.0.0", "@tenphi/tasty": "^3.27.1" } }`,
        `{ "dependencies": { "@acme/a": "1.0.0", COMPILER }, "devDependencies": { "react": "^19.0.0", REACT } }`,
      ],
    ])('moves no other line of dependencies: %s', (_name, before, after) => {
      project({
        'package.json': before,
        'Card.tsx': APP,
        'next.config.ts': NEXT_CONFIG,
      });
      expect(migrate()).toMatchObject({ status: 0 });
      const line = (name: string) => `"@tastyle/${name}": "^${version}"`;
      expect(read('package.json')).toBe(
        after
          .replace('ENTRIES', 'COMPILER, REACT')
          .replace('COMPILER', line('compiler'))
          .replace('REACT', line('react')),
      );
    });

    it('can be all that an app needs', () => {
      project({
        'package.json': manifest(
          {},
          { devDependencies: { '@tenphi/tasty': '^3.27.1' } },
        ),
        'next.config.ts': NEXT_CONFIG,
      });
      expect(migrate()).toMatchObject({ status: 0 });
      expect(JSON.parse(read('package.json'))).toEqual(
        manifest(COMPILER, { devDependencies: {} }),
      );
    });

    it('is a dependency of a library that is built in inject mode', () => {
      const before = `{\r
\t"name": "@acme/ui",\r
\t"peerDependencies": {\r
\t\t"@tenphi/tasty": ">=3"\r
\t},\r
\t"devDependencies": {\r
\t\t"@tenphi/tasty": "3.27.1",\r
\t\t"react": "^19.0.0"\r
\t}\r
}\r
`;
      project({
        'package.json': before,
        'Card.tsx': APP,
        'babel.config.js': `export default {
  plugins: [['@tenphi/tasty/babel-plugin', { mode: 'inject' }]],
};\n`,
      });
      expect(migrate()).toMatchObject({ status: 0 });
      expect(read('package.json')).toBe(
        before
          .replace(
            '"peer',
            `"dependencies": {\r\n\t\t"@tastyle/compiler": "${version}"\r\n\t},\r\n\t"peer`,
          )
          .replace('"@tenphi/tasty": ">=3"', `"@tastyle/react": "^${version}"`)
          .replace('"@tenphi/tasty": "3', `"@tastyle/react": "3`)
          .replace('"3.27.1"', `"${version}"`),
      );
    });
  });

  it('skips the packages of a monorepo that use Tasty 4', () => {
    project({
      'package.json': { name: 'root' },
      'old/package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'old/Card.tsx': APP,
      'new/package.json': manifest({ '@tastyle/react': '^4.0.0' }),
      'new/Card.tsx': APP_V4,
    });
    const { status, output } = migrate();
    expect(status).toBe(0);
    expect(output).toContain(
      '  new: package.json lists the @tastyle packages, new/Card.tsx:1 imports Tasty 4\n',
    );
    expect(read('old/Card.tsx')).toBe(APP_V4);
    expect(read('new/Card.tsx')).toBe(APP_V4);
  });

  it('keeps the format of package.json, and what points to a copy of Tasty', () => {
    const before = `\uFEFF{\r
\t"name": "app",\r
\t"dependencies": { "@tenphi/tasty": "~3.27.1" },\r
\t"resolutions": {\r
\t\t"zod": "4.0.0",\r
\t\t"@tenphi/tasty": "link:../tasty"\r
\t}\r
}`;
    project({
      'package.json': before,
      'a.ts': `import { configure } from '@tenphi/tasty/core';
import { tasty } from '@tenphi/tasty';
`,
    });
    const { output } = migrate();
    expect(read('package.json')).toBe(
      before.replace(
        '"@tenphi/tasty": "~3.27.1"',
        `"@tastyle/core": "^${version}", "@tastyle/react": "^${version}"`,
      ),
    );
    expect(output).toContain('the package tastyle now:\n  package.json:6\n');
  });

  it('replaces an override for the project, and none for one dependency', () => {
    // `@acme/kit` can still need Tasty 3.
    const before = `{
  "dependencies": { "react": "^19.0.0", "@tenphi/tasty": "3.27.1" },
  "overrides": {
    "@acme/kit": { "@tenphi/tasty": "3.27.0" },
    "@tenphi/tasty": "3.27.1",
    "zod": "4.0.0"
  },
  "pnpm": {
    "overrides": { "@tenphi/tasty": "3.27.1" },
    "packageExtensions": { "@acme/kit": { "dependencies": { "@tenphi/tasty": "3.27.0" } } }
  }
}`;
    project({ 'package.json': before, 'Card.tsx': APP });
    const { status, output } = migrate();
    expect(status).toBe(0);
    expect(read('package.json')).toBe(
      before.replaceAll(
        '"@tenphi/tasty": "3.27.1"',
        `"@tastyle/react": "${version}"`,
      ),
    );
    expect(output).toMatch(/still name Tasty 3\. .*\n {2}package\.json:4,10\n/);
  });

  it('keeps the entry of a catalog that something still needs', () => {
    project({
      'package.json': manifest({
        '@acme/kit': '^1.0.0',
        '@tenphi/tasty': 'catalog:site',
      }),
      'pnpm-lock.yaml': '',
      'pnpm-workspace.yaml': `catalog:
  '@tenphi/tasty': 3.20.0
catalogs:
  site:
    '@tenphi/eslint-plugin-tasty': 1.28.0
    '@tenphi/tasty': 3.27.1 # engine
overrides:
  '@acme/kit>@tenphi/tasty': 'catalog:site'
  '@tenphi/tasty': 'catalog:site'
packageExtensions:
  '@acme/kit':
    dependencies:
      '@tenphi/tasty': 3.27.0
`,
      'Card.tsx': APP,
    });
    expect(migrate()).toMatchObject({ status: 0 });
    const major = version.split('.')[0];
    expect(read('pnpm-workspace.yaml')).toBe(`catalog:
  '@tastyle/react': ${version}
catalogs:
  site:
    '@tastyle/eslint-plugin': ^${major}.0.0
    '@tastyle/react': ${version}
    '@tenphi/tasty': 3.27.1 # engine
overrides:
  '@acme/kit>@tenphi/tasty': 'catalog:site'
  '@tastyle/react': 'catalog:site'
packageExtensions:
  '@acme/kit':
    dependencies:
      '@tenphi/tasty': 3.27.0
`);
  });

  it('gives one package of a workspace versions, and leaves its catalog', () => {
    const catalog = `catalog:
  '@tenphi/tasty': 3.27.1
  react: ^19.0.0
`;
    const dependencies = { '@tenphi/tasty': 'catalog:', react: 'catalog:' };
    project({
      'pnpm-lock.yaml': '',
      'pnpm-workspace.yaml': catalog,
      'app/package.json': manifest(dependencies, {
        devDependencies: { '@tenphi/eslint-plugin-tasty': 'catalog:lint' },
        scripts: { check: 'tasty config-sync' },
      }),
      'app/Card.tsx': APP,
      'site/package.json': manifest(dependencies),
      'site/Card.tsx': APP,
    });
    expect(migrate('app')).toMatchObject({ status: 0 });
    expect(JSON.parse(read('app/package.json'))).toMatchObject({
      dependencies: { '@tastyle/react': `^${version}`, react: 'catalog:' },
      devDependencies: {
        '@tastyle/eslint-plugin': `^${version.split('.')[0]}.0.0`,
        tastyle: `^${version}`,
      },
    });
    expect(read('pnpm-workspace.yaml')).toBe(catalog);
  });

  describe('the package tastyle', () => {
    it.each<[string, Files]>([
      ['harnesspm.json', { 'harnesspm.json': { trust: ['@tenphi/tasty'] } }],
      ['a command', { 'ci.yml': 'run: npx tasty config-sync\n' }],
      [
        'a path',
        { 'docs.js': `const docs = 'node_modules/@tenphi/tasty/docs';\n` },
      ],
    ])('is added for %s', (_name, files) => {
      const before = manifest(
        { '@tenphi/tasty': '3.27.1' },
        { type: 'module' },
      );
      project({ 'package.json': before, 'Card.tsx': APP, ...files });
      expect(migrate()).toMatchObject({ status: 0 });
      expect(JSON.parse(read('package.json'))).toEqual({
        ...manifest({ '@tastyle/react': version }, { type: 'module' }),
        devDependencies: { tastyle: version },
      });
      expect(Object.keys(JSON.parse(read('package.json')))).toEqual([
        'name',
        'dependencies',
        'devDependencies',
        'type',
      ]);
    });

    it('is added for a script, which gets the new name of the command', () => {
      const scripts = {
        check: 'tsc && tasty config-sync',
        styles: `tasty styles '{"fill":"#a"}'`,
        other: 'npx -p @tenphi/tasty tasty config; echo tasty',
      };
      project({
        'package.json': { ...manifest({}), name: 'root', scripts },
        'pnpm-lock.yaml': '',
        'pnpm-workspace.yaml': `packages: [app]
catalog:
  "@tenphi/tasty": ^3.27.1
`,
        'app/package.json': manifest({ '@tenphi/tasty': 'catalog:' }),
        'app/Card.tsx': APP,
      });
      expect(migrate()).toMatchObject({ status: 0 });
      expect(JSON.parse(read('package.json'))).toEqual({
        ...manifest({}),
        name: 'root',
        scripts: {
          ...scripts,
          check: 'tsc && tastyle config-sync',
          styles: `tastyle styles '{"fill":"#a"}'`,
        },
        devDependencies: { tastyle: `^${version}` },
      });
      expect(read('pnpm-workspace.yaml')).toBe(`packages: [app]
catalog:
  "@tastyle/react": ^${version}
  tastyle: ^${version}
`);
    });
  });

  it('knows the package manager of an app in a folder of the repository', () => {
    project({
      // For a Git hook.
      'package.json': { private: true, devDependencies: { react: '^19.0.0' } },
      'package-lock.json': '{}',
      'web/package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'web/pnpm-lock.yaml': '',
      'web/examples/app/package.json': manifest({ '@tenphi/tasty': '^3.0.0' }),
      'web/examples/app/yarn.lock': '',
      'web/src/Card.tsx': APP,
    });
    expect(migrate('web').output).toContain('Next: pnpm install,');
    git('checkout', '-q', '.');
    expect(migrate().output).toContain('Next: pnpm install,');
  });

  it('lists core where pnpm and preserveSymlinks hide it', () => {
    const files = {
      'package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'tsconfig.base.json': `{
  // As Node.js does it with --preserve-symlinks.
  "compilerOptions": { "preserveSymlinks": true }
}\n`,
      'Card.tsx': APP,
    };
    project(files);
    expect(migrate()).toMatchObject({ status: 0 });
    expect(read('package.json')).not.toContain('@tastyle/core');

    write({ ...files, 'pnpm-lock.yaml': '' });
    commit();
    expect(migrate()).toMatchObject({ status: 0 });
    expect(JSON.parse(read('package.json')).dependencies).toEqual({
      react: '^19.0.0',
      '@tastyle/core': `^${version}`,
      '@tastyle/react': `^${version}`,
    });
  });

  it('says what it means for the users of a published package', () => {
    const dependencies = { '@tenphi/tasty': '^3.27.1' };
    const ui = { version: '1.0.0', peerDependencies: dependencies };
    const theme = { version: '1.0.0', types: 'index.d.ts', dependencies };
    const app = { version: '1.0.0', main: 'index.js', dependencies };
    project({
      'package.json': { name: 'root', private: true },
      'app/package.json': { name: 'app', ...app },
      'app/Card.tsx': APP,
      'site/package.json': { name: 'site', private: true, ...theme },
      'site/Card.tsx': APP,
      'theme/package.json': { name: 'theme', ...theme },
      'theme/Card.tsx': APP,
      'ui/package.json': { name: '@acme/ui', ...ui },
      'ui/Card.tsx': APP,
    });
    expect(migrate().output).toMatch(
      /this is a breaking change\. .*:\n {2}theme \(theme\)\n {2}@acme\/ui \(ui\)\n\n/,
    );
  });

  it('reads the configs of Babel and ESLint in a package.json', () => {
    const rest = {
      babel: { plugins: ['@tenphi/tasty/babel-plugin'] },
      eslintConfig: { plugins: ['@tenphi/tasty'] },
    };
    project({
      'package.json': manifest({ '@tenphi/tasty': '^3.27.1' }, rest),
      'Card.tsx': APP,
    });
    const { output } = migrate();
    expect(JSON.parse(read('package.json'))).toEqual(
      manifest(
        {
          '@tastyle/compiler': `^${version}`,
          '@tastyle/react': `^${version}`,
        },
        { ...rest, babel: { plugins: ['@tastyle/compiler/babel-plugin'] } },
      ),
    );
    // The prefix of the lint rules, as in an ESLint config.
    expect(output).toMatch(/still name Tasty 3\. .*\n {2}package\.json:15\n/);
  });

  it('goes on after an error in one file', () => {
    // No config has such a key, so the command isn't made for it.
    const config = { '': 1, requires: '>=1.20.0' };
    project({
      'package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'tasty.config.json': config,
      'src/Card.tsx': APP,
    });
    const { status, output } = migrate();
    expect(status).toBe(0);
    expect(output).toMatch(
      /Not read\. .*\n {2}tasty\.config\.json {2}\(skipped by an error: .+\)\n/,
    );
    expect(JSON.parse(read('tasty.config.json'))).toEqual(config);
    expect(read('src/Card.tsx')).toBe(APP_V4);
  });

  it('lists what it leaves alone', () => {
    project({
      'package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'node_modules/react/package.json': { name: 'react', version: '18.3.1' },
      'src/A.vue': `<script>const styles = { width: { '': 1 } };</script>\n`,
      'src/broken.ts': `const a = {;\nconst styles = { width: { '': 1 } };\n`,
      'src/big.js': `// ${'x'.repeat(2_000_000)}\n`,
      'src/latin.ts': '',
      'src/tokens.ts': `// @generated\nexport const tokens = { '#a': { '': '#b', '@dark': '#c' } };\n`,
      'CHANGELOG.md': 'Uses `@tenphi/tasty`.\n',
      'README.md': 'Run `npm i @tenphi/tasty` and `npx tasty config`.\n',
      'src/Card.tsx': APP,
      'src/links.ts': `const links = { '': '#top', about: '#about' };\n`,
      'tsconfig.tsbuildinfo': '{"root":["./node_modules/@tenphi/tasty"]}\n',
    });
    writeFileSync(join(root, 'src/latin.ts'), Buffer.from([0x2f, 0x2f, 0xe9]));
    symlinkSync('Card.tsx', join(root, 'src/Link.tsx'));
    commit();
    write({ 'vendor/other/a.ts': APP });
    execFileSync('git', ['init', '-q', join(root, 'vendor/other')]);

    const dryRun = migrate('--dry-run').output;
    const { status, output } = migrate('--force');
    expect(status).toBe(0);
    expect(dryRun).toBe(
      output
        .replace(/^Changed/, 'Would change')
        .replace(/^Next: .*$/m, 'Next: run it without --dry-run.'),
    );
    expect(output).toContain('  react 18.3.1: Tasty 4 needs 19.0 or later\n');
    expect(output).toMatch(
      /from '' to _ \(1\), .*\n {4}src\/links\.ts:1 {2}links = \{ '': '#top', /,
    );
    expect(output).toMatch(
      /Not read\. .*\n {2}src\/latin\.ts {2}\(not UTF-8\)\n {2}src\/big\.js {2}\(more than 2 MB\)\n {2}src\/A\.vue:1\n {2}src\/broken\.ts:2 {2}\(line 1: Unexpected token\)\n/,
    );
    expect(output).toMatch(
      /Repositories of their own\. .*\n {2}vendor\/other\/\n/,
    );
    expect(output).toMatch(/but generated\. .*\n {2}src\/tokens\.ts\n/);
    expect(output).toMatch(/still name Tasty 3\. .*\n {2}README\.md:1\n/);
    expect(output).not.toContain('Link.tsx');
    expect(output).not.toContain('CHANGELOG');
    expect(output).not.toContain('tsbuildinfo');
    expect(read('vendor/other/a.ts')).toBe(APP);
    expect(read('src/tokens.ts')).toContain(`{ _: '#b', '@dark': '#c' }`);
  });

  it('works on a folder of a repository, but not on a part of a package', () => {
    project({
      'a/package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'a/src/Card.tsx': APP,
      'b/package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'b/Card.tsx': APP,
    });
    expect(migrate('a/src')).toMatchObject({
      status: 2,
      output: expect.stringContaining('tastyle migrate a\n'),
    });
    expect(migrate('a')).toMatchObject({ status: 0 });
    expect(read('a/src/Card.tsx')).toBe(APP_V4);
    expect(read('b/Card.tsx')).toBe(APP);
  });

  it('knows a floor in one package by the defaults in another', () => {
    project({
      'package.json': { name: 'root' },
      'a/package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'a/Card.tsx': APP,
      'b/package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'b/Card.tsx': APP.replace("''", '_'),
    });
    expect(migrate()).toMatchObject({ status: 0 });
    expect(read('b/Card.tsx')).toBe(APP_V4.replace('_:', '__:'));
  });

  it('counts the packages that Svelte, Vue and MDX files import', () => {
    project({
      'package.json': manifest(
        { '@tenphi/tasty': '^3.27.1' },
        { scripts: { types: 'tsc --noEmit' } },
      ),
      'a.svelte': `<script>import '@tenphi/tasty/core';</script>\n`,
      'a.mdx': `import {
  tastyIntegration,
} from '@tenphi/tasty/ssr/astro';

\`\`\`tsx
import { tasty } from '@tenphi/tasty';
\`\`\`
`,
    });
    expect(migrate()).toMatchObject({ status: 0 });
    expect(JSON.parse(read('package.json')).dependencies).toEqual({
      react: '^19.0.0',
      '@tastyle/astro': `^${version}`,
      '@tastyle/core': `^${version}`,
    });
  });

  it('lists the settings that name Tasty 3 in another way', () => {
    project({
      'package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'src/Card.tsx': APP,
      'a.js': `export const external = [/^@tenphi\\/tasty/];
export const ignore = '/node_modules/(?!(@tenphi)/)';
export const isOwn = (name) => name.startsWith('@tenphi/');
export const glaze = '@tenphi/glaze';
export const styles = 'style[data-tasty-ssr]';\n`,
    });
    expect(migrate().output).toMatch(
      /still name Tasty 3\. .*\n {2}a\.js:1,2,3,5\n/,
    );
  });

  it('only asks about the maps of a package without Tasty', () => {
    const code = `export const names = { '': 'None', _: 'Other' };
export const fill = { '': '#a', hovered: '#b' };\n`;
    project({
      'package.json': manifest(
        { '@tenphi/tasty': '^3.27.1' },
        { name: 'root', workspaces: ['tools'] },
      ),
      'src/Card.tsx': APP,
      // It belongs to the package around it.
      'src/esm/package.json': { type: 'module' },
      'src/esm/names.js': code,
      'tools/package.json': { name: 'tools' },
      'tools/names.js': code,
    });
    const { status, output } = migrate();
    expect(status).toBe(0);
    expect(read('src/esm/names.js')).toContain("{ _: 'None', __: 'Other' }");
    expect(read('tools/names.js')).toBe(code);
    expect(output).toMatch(
      /its '' to _\.\n {4}tools\/names\.js:1 .*\n {4}tools\/names\.js:2 /,
    );
  });

  it('lists a constant for a key that another file uses', () => {
    project({
      'package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'src/keys.ts': `export const BASE = '';
export const STATE = { base: '', big: 'size=big' } as const;
export enum Key { None = '', Big = 'size=big' }
export const form = { name: '', BASE: 1 };
`,
      'src/Card.tsx': `${APP}
const styles = {
  fill: { [BASE]: '#a' },
  gap: { [STATE.base]: '1x' },
  width: { [Key.None]: '1x' },
  [form.name]: { color: '#a' },
};
`,
    });
    const { output } = migrate();
    expect(output).toMatch(
      /write '_'\.\n {4}src\/keys\.ts:1 .*\n {4}src\/keys\.ts:2 .*\n {4}src\/keys\.ts:3 .*\n\n/,
    );
  });

  it('lists a function that joins the states of a key in another file', () => {
    project({
      'package.json': manifest({ '@tenphi/tasty': '^3.27.1' }),
      'src/states.ts': `export const any = (a: string, b: string) => \`\${a} | \${b}\`;
export function some(...states: string[]) {
  return states.join(' | ');
}
export const title = (a: string, b: string) => \`\${a} | \${b}\`;
`,
      'src/Card.tsx': `${APP}
const styles = {
  gap: { [any('open & big', 'wide')]: '1x' },
  width: { [states.some('a & b', 'c')]: '1x' },
};
`,
    });
    const { output } = migrate();
    expect(output).toMatch(
      /check which of them you need\.\n {4}src\/states\.ts:1 .*\n {4}src\/states\.ts:3 .*\n\n/,
    );
  });

  it('has nothing to do in a project without Tasty', () => {
    project({
      'package.json': manifest({}),
      'a.js': `export const names = { '': 'Default', _: 1 };\n`,
    });
    expect(migrate()).toEqual({
      status: 0,
      output:
        'Nothing to change: no package here uses Tasty 3, which is @tenphi/tasty.\n',
    });
  });

  it('explains itself', () => {
    expect(migrate('--help')).toMatchObject({
      status: 0,
      output: expect.stringMatching(/^Usage: tastyle migrate/),
    });
    expect(migrate('a', 'b')).toMatchObject({ status: 2 });
    expect(migrate('--all')).toMatchObject({ status: 2 });
  });
});

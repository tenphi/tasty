import { releaseGroup } from './scripts/workspace.mjs';

/**
 * The packages with a build. Their entries are the public `exports` of
 * package.json. The internal ones are only for the packages here, so knip
 * reports what none of them uses.
 */
const packages = Object.fromEntries(
  releaseGroup()
    .filter(({ manifest }) => manifest.exports)
    .map(({ name, manifest }) => [
      name.replace('@tastyle/', 'packages/'),
      {
        entry: [
          ...Object.values(manifest.exports)
            .filter((target) => typeof target !== 'string')
            .map((target) => target.import)
            .filter(
              (file) =>
                !file.includes('/internal/') ||
                // For `tastyle migrate`, a `.mjs` file that knip sees using the
                // built package.
                file.endsWith('/state-keys.js'),
            )
            .map((file) => file.replace(/^\.\/dist\/(.+)\.js$/, 'src/$1.ts')),
          'src/**/*.{test,bench}.{ts,tsx}',
        ],
        project: ['src/**/*.{ts,tsx,mjs}'],
      },
    ]),
);

packages['packages/astro'].entry.push(
  'src/fixtures/**/{astro.config.mjs,tasty-setup.ts,*.astro}',
);

/** @type {import('knip').KnipConfig} */
export default {
  workspaces: {
    '.': {
      // The apps that `check:apps-compat` installs have manifests of their own.
      entry: [
        'tests/**/*.test.ts',
        'scripts/**/*.{mjs,tsx}',
        '!scripts/apps-compat/**',
      ],
      project: [
        'tests/**/*.ts',
        'scripts/**/*.{mjs,tsx}',
        '!scripts/apps-compat/**',
      ],
    },
    ...packages,
    'packages/tastyle': {
      entry: [
        'bin/{config,config-sync,migrate,styles}.mjs',
        'src/**/*.test.ts',
        'src/harness-fixtures/*.mjs',
      ],
      project: ['bin/**/*.mjs', 'src/**/*.{ts,mjs}'],
    },
  },
  ignoreWorkspaces: ['apps/website', 'packages/eslint-plugin'],
  // No file of `@tastyle/react` imports it: it is there for its command, docs
  // and rules.
  ignoreDependencies: ['tastyle'],
  ignoreExportsUsedInFile: true,
  // The code asks for optional peers on purpose, and says so when one is
  // missing. The website uses a catalog of its own, and knip doesn't read its
  // package.json.
  exclude: ['optionalPeerDependencies', 'catalog'],
};

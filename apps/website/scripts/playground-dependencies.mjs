import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The live sandbox and downloaded Vite projects support the same imports.
const packages = [
  '@tastyle/react',
  '@tenphi/glaze',
  '@uniaria/core',
  '@uniaria/react',
];

const root = fileURLToPath(new URL('../', import.meta.url));
const readPackage = (path) =>
  JSON.parse(readFileSync(resolve(root, path, 'package.json'), 'utf8'));

export function playgroundDependencies({ absolutePaths = false } = {}) {
  const pkg = readPackage('.');
  return Object.fromEntries(
    packages.map((name) => {
      const spec = pkg.dependencies?.[name] ?? pkg.devDependencies?.[name];
      if (!spec)
        throw new Error(
          `Missing playground dependency ${name} in package.json`,
        );
      // npm can't read pnpm's catalogs, so pin the version the site runs.
      const version = spec.startsWith('catalog:')
        ? readPackage(`node_modules/${name}`).version
        : spec;
      // npm installs the snapshot in a temporary directory.
      return [
        name,
        absolutePaths && version.startsWith('file:')
          ? 'file:' + resolve(root, version.slice(5))
          : version,
      ];
    }),
  );
}

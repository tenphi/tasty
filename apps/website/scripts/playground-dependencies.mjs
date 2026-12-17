import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The live sandbox and downloaded Vite projects support the same imports.
const packages = [
  '@tenphi/tasty',
  '@tenphi/glaze',
  '@uniaria/core',
  '@uniaria/react',
];

export function playgroundDependencies({ absolutePaths = false } = {}) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
  return Object.fromEntries(
    packages.map((name) => {
      const version = pkg.dependencies?.[name] ?? pkg.devDependencies?.[name];
      if (!version)
        throw new Error(
          `Missing playground dependency ${name} in package.json`,
        );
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

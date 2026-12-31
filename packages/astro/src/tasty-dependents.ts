import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** The name of a package of Tasty. */
export const TASTY_PACKAGE = /^@tastyle\//;

/**
 * The packages that import Tasty, directly or through another package, among
 * all that the app in the folder `root` installs.
 */
export function findTastyDependents(root: string): string[] {
  // The site can be in a folder of the app, without a manifest of its own.
  const app = findUp(root, 'package.json');
  if (!app) return [];

  /** The name of the package in each folder. The loop adds what it finds. */
  const packages = new Map([[app, '']]);
  /** The names of the packages that list each package. The app's is empty. */
  const dependents = new Map<string, Set<string>>();

  for (const [dir, name] of packages) {
    const manifest = JSON.parse(
      readFileSync(join(dir, 'package.json'), 'utf8'),
    );

    for (const dependency of Object.keys({
      ...manifest.dependencies,
      ...manifest.optionalDependencies,
      ...manifest.peerDependencies,
      ...(dir === app && manifest.devDependencies),
    })) {
      const names = dependents.get(dependency) ?? new Set();
      dependents.set(dependency, names.add(name));
      if (TASTY_PACKAGE.test(dependency)) continue;

      const path = join('node_modules', dependency);
      const parent = findUp(dir, join(path, 'package.json'));
      if (!parent) continue;
      // When pnpm links a package, only its real folder has its dependencies.
      const found = realpathSync(join(parent, path));
      if (!packages.has(found)) packages.set(found, dependency);
    }
  }

  const result = new Set<string>();
  const addDependents = (dependency: string) => {
    for (const name of dependents.get(dependency) ?? []) {
      if (!name || result.has(name)) continue;
      result.add(name);
      addDependents(name);
    }
  };
  for (const dependency of dependents.keys()) {
    if (TASTY_PACKAGE.test(dependency)) addDependents(dependency);
  }
  return [...result];
}

/** The nearest folder, from `dir` upward, that has the file `path`. */
function findUp(dir: string, path: string): string | undefined {
  if (existsSync(join(dir, path))) return dir;
  const parent = dirname(dir);
  return parent === dir ? undefined : findUp(parent, path);
}

import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

import { releaseGroup } from './release-group.mjs';

/**
 * Pack packages into `dir`: the release group, unless told otherwise. They
 * depend on each other in the exact version, which npm doesn't have yet, so
 * install their tarballs together. Returns the path of each tarball by package
 * name.
 */
export function packPackages(dir, packages = releaseGroup) {
  return Object.fromEntries(
    packages.map(({ name, dir: cwd }) => {
      const tarball = join(
        dir,
        `${name.replace('@', '').replace('/', '-')}.tgz`,
      );
      execFileSync('pnpm', ['pack', '--out', tarball], { cwd, stdio: 'pipe' });
      return [name, tarball];
    }),
  );
}

import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

/**
 * Pack `@tenphi/tasty` and `tastyle`, which depends on that exact version, into
 * `dir`. Install the tarballs together. Returns their paths.
 */
export function packPackages(dir) {
  return ['', 'packages/tastyle'].map((folder, index) => {
    const tarball = join(dir, `package-${index}.tgz`);
    execFileSync('pnpm', ['pack', '--out', tarball], {
      cwd: join(root, folder),
      stdio: 'pipe',
    });
    return tarball;
  });
}

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));

/**
 * The packages that are always released together, under one version: the `fixed`
 * group of `.changeset/config.json`. Each is in the folder of its own name.
 */
export const releaseGroup = readJson('.changeset/config.json').fixed[0].map(
  (name) => {
    const folder = `packages/${name.replace('@tastyle/', '')}`;
    return {
      name,
      dir: join(root, folder),
      manifest: readJson(`${folder}/package.json`),
    };
  },
);

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repository = fileURLToPath(new URL('../', import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

/**
 * The name, the folder and the manifest of each package this workspace
 * publishes. A private package, and a folder without a `package.json`, is not
 * one of them.
 */
export function publishedPackages(root = repository) {
  return readdirSync(join(root, 'packages'))
    .map((folder) => join(root, 'packages', folder))
    .filter((dir) => existsSync(join(dir, 'package.json')))
    .map((dir) => ({ dir, manifest: readJson(join(dir, 'package.json')) }))
    .filter(({ manifest }) => !manifest.private)
    .map((pkg) => ({ name: pkg.manifest.name, ...pkg }));
}

/**
 * The packages that are always released together, under one version: the `fixed`
 * group of `.changeset/config.json`.
 */
export function releaseGroup(root = repository) {
  const [names] = readJson(join(root, '.changeset/config.json')).fixed;
  return publishedPackages(root).filter(({ name }) => names.includes(name));
}

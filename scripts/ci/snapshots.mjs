// Gives every package the workspace publishes the same snapshot version, and
// writes the pull request comment that lists them.
//
// Usage: node scripts/ci/snapshots.mjs <version>
import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { publishedPackages } from '../workspace.mjs';

const RANGES = ['dependencies', 'optionalDependencies', 'peerDependencies'];

/**
 * Sets the version in each `package.json` that isn't private, and returns the
 * names. The packages depend on each other through `workspace:*`: it is
 * published as that exact version, and changesets takes the publish order from
 * it.
 */
export function setSnapshotVersion(version, root) {
  const packages = publishedPackages(root);
  const names = packages.map(({ manifest }) => manifest.name).sort();

  for (const { dir, manifest } of packages) {
    manifest.version = version;
    for (const field of RANGES) {
      for (const name of Object.keys(manifest[field] ?? {})) {
        if (names.includes(name)) manifest[field][name] = 'workspace:*';
      }
    }
    writeFileSync(
      join(dir, 'package.json'),
      `${JSON.stringify(manifest, null, 2)}\n`,
    );
  }

  return names;
}

/** The text of the pull request comment. */
export function snapshotMessage({ version, packages }) {
  return [
    `Version \`${version}\`. The packages depend on each other in exactly this version.`,
    [
      '| Package | Install |',
      '| --- | --- |',
      ...packages.map(
        (name) =>
          `| [\`${name}\`](https://www.npmjs.com/package/${name}/v/${version}) | \`pnpm add ${name}@${version}\` |`,
      ),
    ].join('\n'),
    'Each push publishes new ones while the pull request has the `snapshot` label.',
  ].join('\n\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const version = process.argv[2];
  if (!version)
    throw new Error('Usage: node scripts/ci/snapshots.mjs <version>');
  const packages = setSnapshotVersion(version);
  const output = `version=${version}\npackages=${JSON.stringify(packages)}\n`;
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, output);
  process.stdout.write(output);
}

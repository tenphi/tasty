import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const MAIN_PACKAGE = '@tenphi/tasty';

/**
 * Tasty's tags stay `v<version>`, as they were before the repository had other
 * packages. The others name theirs, because their versions overlap with Tasty's.
 */
export function releaseTag({ name, version }) {
  return name === MAIN_PACKAGE ? `v${version}` : `${name}@${version}`;
}

/** The text under a version's heading in a changelog, or an empty string. */
export function changelogEntry(changelog, version) {
  const lines = changelog.split('\n');
  const start = lines.indexOf(`## ${version}`);
  if (start === -1) return '';
  const length = lines.slice(start + 1).findIndex((l) => l.startsWith('## '));
  const end = length === -1 ? lines.length : start + 1 + length;
  return lines
    .slice(start + 1, end)
    .join('\n')
    .trim();
}

/** The folder of each package in the workspace, by package name. */
function packageFolders(root) {
  const folders = [
    root,
    ...readdirSync(join(root, 'packages')).map((n) =>
      join(root, 'packages', n),
    ),
  ];
  return new Map(
    folders.map((dir) => [
      JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).name,
      dir,
    ]),
  );
}

/**
 * Create a GitHub release, with its tag on the released commit, for each
 * package `changeset publish` published. A failed release doesn't stop the
 * others: a second run of the job would find nothing to publish.
 */
export default async function createReleases({
  packages,
  github,
  repo,
  sha,
  root = process.cwd(),
}) {
  const folders = packageFolders(root);
  const failures = [];

  for (const { name, version } of packages) {
    const tag = releaseTag({ name, version });
    const prerelease = version.includes('-');
    try {
      const changelog = join(folders.get(name), 'CHANGELOG.md');
      await github.rest.repos.createRelease({
        ...repo,
        tag_name: tag,
        target_commitish: sha,
        name: tag,
        body: changelogEntry(readFileSync(changelog, 'utf8'), version),
        prerelease,
        // The repository's "Latest" release is always Tasty's.
        make_latest: String(name === MAIN_PACKAGE && !prerelease),
      });
    } catch (error) {
      failures.push(new Error(`${tag}: ${error.message}`, { cause: error }));
    }
  }

  if (failures.length) {
    throw new AggregateError(
      failures,
      `No GitHub release for ${failures.map((f) => f.message).join('; ')}`,
    );
  }
}

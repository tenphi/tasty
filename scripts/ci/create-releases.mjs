import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { publishedPackages, releaseGroup } from '../workspace.mjs';

const SECTIONS = ['Major Changes', 'Minor Changes', 'Patch Changes'];

/**
 * The entries of one version in a changelog. Lists of updated dependencies are
 * left out: they only repeat the versions of this repository's own packages.
 */
function changelogEntries({ dir, manifest }) {
  const changelog = readFileSync(join(dir, 'CHANGELOG.md'), 'utf8');
  const notes = changelog
    .split(/^## /m)
    .find((part) => part.startsWith(`${manifest.version}\n`));

  return (notes ?? '')
    .split(/^### /m)
    .slice(1)
    .flatMap((part) => {
      const [section, ...entries] = part.split(/^- /m);
      return entries.map((text) => ({
        section: section.trim(),
        text: text.trim(),
      }));
    })
    .filter(({ text }) => !text.startsWith('Updated dependencies'));
}

/**
 * The text of a release. A change to several packages is in the changelog of
 * each, so it is listed once, with their names, under its biggest bump.
 */
function releaseNotes(packages) {
  const entries = new Map();
  for (const pkg of packages) {
    for (const { section, text } of changelogEntries(pkg)) {
      const entry = entries.get(text) ?? { names: [], sections: [] };
      entry.names.push(`\`${pkg.name}\``);
      entry.sections.push(SECTIONS.indexOf(section));
      entries.set(text, entry);
    }
  }

  return SECTIONS.flatMap((section, index) => {
    const lines = [...entries]
      .filter(([, { sections }]) => Math.min(...sections) === index)
      .map(([text, { names }]) =>
        packages.length > 1 ? `- ${names.join(', ')}: ${text}` : `- ${text}`,
      );
    return lines.length ? [`### ${section}`, ...lines] : [];
  }).join('\n\n');
}

/**
 * The releases that belong to the versions in the workspace: one `v<version>`
 * for the packages of the `fixed` group, which always share a version, and
 * `<name>@<version>` for each of the others.
 */
function currentReleases(root) {
  const group = releaseGroup(root);
  const names = group.map(({ name }) => name);
  const others = publishedPackages(root).filter(
    ({ name }) => !names.includes(name),
  );

  return [
    { tag: `v${group[0].manifest.version}`, packages: group, isMain: true },
    ...others.map((pkg) => ({
      tag: `${pkg.name}@${pkg.manifest.version}`,
      packages: [pkg],
      isMain: false,
    })),
  ];
}

/**
 * Create the GitHub releases, with their tags, that the versions in the
 * workspace don't have yet. Call it only when npm has all these versions. It
 * asks GitHub what exists, so a second run completes a first one that failed.
 */
export default async function createReleases({ github, repo, sha, root }) {
  const { createRelease, getLatestRelease, getReleaseByTag } =
    github.rest.repos;
  const failures = [];

  /** The release that a request finds, or undefined when GitHub has none. */
  async function find(request) {
    try {
      return (await request).data;
    } catch (error) {
      if (error.status === 404) return undefined;
      throw error;
    }
  }

  /** Whether GitHub's "Latest" release is of an older version than this tag. */
  async function isNewest(tag) {
    const latest = await find(getLatestRelease(repo));
    return (
      !latest || tag.localeCompare(latest.tag_name, 'en', { numeric: true }) > 0
    );
  }

  for (const { tag, packages, isMain } of currentReleases(root)) {
    const prerelease = packages[0].manifest.version.includes('-');
    try {
      if (await find(getReleaseByTag({ ...repo, tag }))) continue;
      await createRelease({
        ...repo,
        tag_name: tag,
        target_commitish: sha,
        name: tag,
        body: releaseNotes(packages),
        prerelease,
        // The repository's "Latest" release is the newest one of the group. The
        // job of an older version, run again, must not take it back.
        make_latest: String(isMain && !prerelease && (await isNewest(tag))),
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

// Moves the packages the website runs to their newest release, in the
// `website` catalog of pnpm-workspace.yaml.
//
// npm decides the version, so a run with nothing to do changes nothing, and a
// daily run picks up a release whose own run failed. npm can take minutes to
// show a new version, so this waits for the ones it knows of: Tasty's are in
// the package.json files here, and a release of Glaze passes its own.
//
// Usage: node scripts/ci/bump-website.mjs <tasty|glaze> [glaze-version]

import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

import { publishedPackages, releaseGroup } from '../workspace.mjs';

const WORKSPACE = 'pnpm-workspace.yaml';
const STABLE = /^\d+\.\d+\.\d+$/;
// Look at once, then every minute for ten minutes. The job's timeout must
// leave room for this.
const REGISTRY_ATTEMPTS = 11;
const REGISTRY_RETRY_MS = 60_000;

/** The line of a package with an exact version in the `website` catalog. */
const catalogLine = (name) =>
  new RegExp(
    `^( {2}website:\\n(?: {4}.*\\n)*? {4}'?${name}'?: )(\\d+\\.\\d+\\.\\d+(?:-\\S+)?)$`,
    'm',
  );

export function catalogVersion(yaml, name) {
  return catalogLine(name).exec(yaml)?.[2];
}

/** Leaves out the packages that the catalog doesn't list. */
export function setCatalogVersion(yaml, names, version) {
  return names.reduce(
    (text, name) =>
      text.replace(catalogLine(name), (_, before) => before + version),
    yaml,
  );
}

/** The three numbers of a version, which are 0.0.0 for a snapshot. */
const numbers = (version) => version.split('-')[0].split('.').map(Number);
const major = (version) => numbers(version)[0];

function compare(a, b) {
  const left = numbers(a);
  const right = numbers(b);
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

/**
 * The newest stable release on the installed major version, or on any when a
 * snapshot is installed. The installed one when npm shows nothing newer: a
 * stale answer must not cause a downgrade, and `0.0.0`, which only holds a name
 * on npm, is no release.
 */
export function targetVersion(installed, published) {
  const anyMajor = !STABLE.test(installed);
  return published
    .filter(
      (v) => STABLE.test(v) && (anyMajor || major(v) === major(installed)),
    )
    .reduce((best, v) => (compare(v, best) > 0 ? v : best), installed);
}

/**
 * What to move: the packages that share a version, and the version to wait for.
 * The website runs only some of Tasty's packages, but they need the others in
 * the same version.
 */
function releasesOf(name, glazeVersion) {
  if (name === 'tasty') {
    const group = releaseGroup();
    const names = group.map((pkg) => pkg.name);
    const others = publishedPackages().filter((p) => !names.includes(p.name));
    return [
      { title: 'Tasty', names, expected: group[0].manifest.version },
      ...others.map(({ name, manifest }) => ({
        title: name,
        names: [name],
        expected: manifest.version,
      })),
    ];
  }
  if (name === 'glaze') {
    if (glazeVersion && !STABLE.test(glazeVersion)) {
      throw new Error(`${glazeVersion} is not a stable x.y.z version.`);
    }
    const title = '@tenphi/glaze';
    return [{ title, names: [title], expected: glazeVersion }];
  }
  throw new Error('Usage: bump-website.mjs <tasty|glaze> [glaze-version]');
}

/**
 * The versions that npm has of every one of the packages. `npm view` uses the
 * registry the runner is configured for.
 */
function publishedVersions(names) {
  return names
    .map((name) => {
      const output = execFileSync(
        'npm',
        ['view', name, 'versions', '--json', '--prefer-online'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
      );
      return [JSON.parse(output)].flat();
    })
    .reduce((shared, versions) => shared.filter((v) => versions.includes(v)));
}

/**
 * Adds the versions on npm to each release. After ten minutes it goes on
 * without an expected one: the daily run looks again.
 */
async function withPublished(releases) {
  for (let attempt = 1; ; attempt++) {
    const read = releases.map((release) => ({
      ...release,
      published: publishedVersions(release.names),
    }));
    const missing = read
      .filter(
        ({ expected, installed, published }) =>
          expected &&
          compare(expected, installed) > 0 &&
          !published.includes(expected),
      )
      .map(({ title, expected }) => `${title} ${expected}`);
    if (!missing.length) return read;

    const problem = `npm doesn't show ${missing.join(' and ')} yet`;
    if (attempt === REGISTRY_ATTEMPTS) {
      console.log(`::warning::${problem}.`);
      return read;
    }
    console.log(
      `${problem} (${attempt}/${REGISTRY_ATTEMPTS}). Trying again in 60s.`,
    );
    await delay(REGISTRY_RETRY_MS);
  }
}

async function main([name, glazeVersion]) {
  let yaml = readFileSync(WORKSPACE, 'utf8');
  const releases = releasesOf(name, glazeVersion).map((release) => {
    const installed = release.names
      .map((pkg) => catalogVersion(yaml, pkg))
      .find(Boolean);
    if (!installed) {
      throw new Error(
        `${release.title} has no exact version in the website catalog of ${WORKSPACE}.`,
      );
    }
    return { ...release, installed };
  });

  const moved = [];
  for (const release of await withPublished(releases)) {
    const { title, names, installed, published } = release;
    const target = targetVersion(installed, published);
    const next = setCatalogVersion(yaml, names, target);
    if (next === yaml) {
      console.log(`::notice::${title}: nothing newer than ${installed}.`);
    } else {
      console.log(`::notice::${title}: ${installed} -> ${target}`);
      moved.push(`${title} to ${target}`);
      yaml = next;
    }

    // A new major needs a migration by hand. Say so instead of staying silent.
    const newest = targetVersion('0.0.0-snapshot', published);
    if (major(newest) > major(target)) {
      console.log(
        `::warning::${title} ${newest} is a new major version. Move the website to it by hand.`,
      );
    }
  }

  if (moved.length) writeFileSync(WORKSPACE, yaml);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `moved=${moved.join(', ')}\n`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((error) => {
    console.log(`::error::${error.message}`);
    process.exitCode = 1;
  });
}

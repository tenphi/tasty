// Moves one of the packages the website runs to its newest release, in the
// `website` catalog of pnpm-workspace.yaml.
//
// npm decides the version, so a run with nothing to do changes nothing, and a
// daily run picks up a release whose own run failed. A release passes the
// version it just published: npm can take minutes to show it, so this waits
// until it does.
//
// Usage: node scripts/ci/bump-website.mjs <package-name> [expected-version]

import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const WORKSPACE = 'pnpm-workspace.yaml';
const STABLE = /^(\d+)\.(\d+)\.(\d+)$/;
// Look at once, then every minute for ten minutes. The job's timeout must
// leave room for this.
const REGISTRY_ATTEMPTS = 11;
const REGISTRY_RETRY_MS = 60_000;

/** The parts of a workspace file around a version in the `website` catalog. */
function splitAtVersion(yaml, name) {
  const catalog = /^ {2}website:\n(?: {4}.*\n)+/m.exec(yaml);
  const key = `\n    '${name}': `;
  const at = catalog ? catalog[0].indexOf(key) : -1;
  const start = at < 0 ? -1 : catalog.index + at + key.length;
  const end = yaml.indexOf('\n', start);
  const version = start < 0 ? '' : yaml.slice(start, end);
  if (!STABLE.test(version)) {
    throw new Error(
      `${name} has no exact version in the website catalog of ${WORKSPACE}.`,
    );
  }
  return { before: yaml.slice(0, start), version, after: yaml.slice(end) };
}

export function catalogVersion(yaml, name) {
  return splitAtVersion(yaml, name).version;
}

export function setCatalogVersion(yaml, name, version) {
  const { before, after } = splitAtVersion(yaml, name);
  return before + version + after;
}

function compare(a, b) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

const major = (version) => Number(version.split('.')[0]);

/**
 * The newest stable release on the installed major version, or the installed
 * one when npm shows nothing newer: a stale answer must not cause a downgrade.
 * A snapshot, `0.0.0-snapshot.<sha>`, is not stable.
 */
export function targetVersion(installed, published) {
  return published
    .filter((v) => STABLE.test(v) && major(v) === major(installed))
    .reduce((best, v) => (compare(v, best) > 0 ? v : best), installed);
}

// `npm view` uses the registry the runner is configured for.
function publishedVersions(name) {
  const output = execFileSync(
    'npm',
    ['view', name, 'versions', '--json', '--prefer-online'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
  );
  return [JSON.parse(output)].flat();
}

async function waitForVersions(name, expected) {
  const attempts = expected ? REGISTRY_ATTEMPTS : 1;
  for (let attempt = 1; ; attempt++) {
    let problem;
    try {
      const versions = publishedVersions(name);
      if (!expected || versions.includes(expected)) return versions;
      problem = `npm doesn't show ${name}@${expected} yet`;
    } catch (error) {
      problem = `Can't read the versions of ${name}: ${error.message}`;
    }
    if (attempt >= attempts) throw new Error(problem);
    console.log(`${problem} (${attempt}/${attempts}). Trying again in 60s.`);
    await delay(REGISTRY_RETRY_MS);
  }
}

async function main([name, expected]) {
  if (!name) {
    throw new Error(
      'Usage: bump-website.mjs <package-name> [expected-version]',
    );
  }
  if (expected && !STABLE.test(expected)) {
    throw new Error(`${expected} is not a stable x.y.z version.`);
  }

  const yaml = readFileSync(WORKSPACE, 'utf8');
  const installed = catalogVersion(yaml, name);
  const isNews = expected && compare(expected, installed) > 0;
  const published = await waitForVersions(name, isNews ? expected : undefined);
  const target = targetVersion(installed, published);
  const changed = target !== installed;

  if (changed) writeFileSync(WORKSPACE, setCatalogVersion(yaml, name, target));
  console.log(
    changed
      ? `::notice::${name}: ${installed} -> ${target}`
      : `::notice::${name} is up to date at ${installed}.`,
  );

  // A new major needs a migration by hand. Say so instead of staying silent.
  const next = published.filter(
    (v) => STABLE.test(v) && major(v) > major(installed),
  );
  if (next.length) {
    console.log(
      `::warning::${name} ${next.sort(compare).at(-1)} is a new major version. Move the website to it by hand.`,
    );
  }

  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `changed=${changed}\ntarget=${target}\n`,
    );
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((error) => {
    console.log(`::error::${error.message}`);
    process.exitCode = 1;
  });
}

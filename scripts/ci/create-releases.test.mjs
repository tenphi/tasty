import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import createReleases from './create-releases.mjs';

const REPO = { owner: 'tenphi', repo: 'tasty' };
const PLUGIN = '@tastyle/eslint-plugin';

// Changelogs as changesets writes them.
const SPLIT = `[#1](https://x/1) Thanks [@tenphi](https://x)! - Tasty is a set of packages.

  - Rename the imports:

    \`\`\`js
    import { tasty } from '@tastyle/react';
    - not an entry
    \`\`\``;
const UPDATED = `- Updated dependencies [[\`abc1234\`](https://x/abc1234)]:
  - @tastyle/core@4.0.0`;
const NOTHING = 'No changes in this release.';

const changelog = (name, ...versions) =>
  [`# ${name}`, ...versions].join('\n\n') + '\n';

describe('createReleases', () => {
  let root;
  let releases;
  let latest;

  /** Writes a package. Without a version it is private. */
  function write(folder, name, version, ...changes) {
    const dir = join(root, folder);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify(version ? { name, version } : { name, private: true }),
    );
    if (version) {
      writeFileSync(join(dir, 'CHANGELOG.md'), changelog(name, ...changes));
    }
  }

  function writeFixed(...names) {
    mkdirSync(join(root, '.changeset'), { recursive: true });
    writeFileSync(
      join(root, '.changeset/config.json'),
      JSON.stringify({ fixed: [names] }),
    );
  }

  /** Runs the script against a GitHub that has `releases`. */
  async function run({ fail = () => {} } = {}) {
    const created = [];
    const found = (tag) => {
      if (!releases.has(tag)) {
        throw Object.assign(new Error('Not Found'), { status: 404 });
      }
      return { data: { tag_name: tag } };
    };
    await createReleases({
      github: {
        rest: {
          repos: {
            getReleaseByTag: async ({ tag }) => found(tag),
            getLatestRelease: async () => found(latest),
            async createRelease(options) {
              fail(options.tag_name);
              releases.add(options.tag_name);
              created.push(options);
            },
          },
        },
      },
      repo: REPO,
      sha: 'abc123',
      root,
    });
    return created;
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'tasty-releases-'));
    releases = new Set();
    latest = undefined;
    writeFixed(
      '@tastyle/core',
      '@tastyle/react',
      '@tastyle/compiler',
      '@tastyle/astro',
      'tastyle',
    );
    write('packages/core', '@tastyle/core', '4.0.0', '## 4.0.0', NOTHING);
    write(
      'packages/react',
      '@tastyle/react',
      '4.0.0',
      '## 4.0.0',
      `### Major Changes\n\n- ${SPLIT}`,
      `### Patch Changes\n\n- React fix.\n${UPDATED}`,
      '## 3.27.1',
      '### Patch Changes\n\n- Older.',
    );
    for (const name of ['compiler', 'astro']) {
      write(
        `packages/${name}`,
        `@tastyle/${name}`,
        '4.0.0',
        '## 4.0.0',
        `### Patch Changes\n\n${UPDATED}`,
      );
    }
    write(
      'packages/tastyle',
      'tastyle',
      '4.0.0',
      '## 4.0.0',
      `### Minor Changes\n\n- ${SPLIT}\n\n- New command.`,
      `### Patch Changes\n\n${UPDATED}`,
    );
    write(
      'packages/eslint-plugin',
      PLUGIN,
      '4.1.0',
      '## 4.1.0',
      '### Minor Changes\n\n- New rule.',
      `### Patch Changes\n\n- Rule fix.\n${UPDATED}`,
      '## 4.0.0',
      '### Major Changes\n\n- Older.',
    );
    write('packages/private', 'private');
    // Not a package: a folder left behind by a build, for example.
    mkdirSync(join(root, 'packages/empty'));
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('creates one release for the group and one for each other package', async () => {
    expect(await run()).toEqual([
      {
        ...REPO,
        tag_name: 'v4.0.0',
        target_commitish: 'abc123',
        name: 'v4.0.0',
        body: [
          '### Major Changes',
          `- \`@tastyle/react\`, \`tastyle\`: ${SPLIT}`,
          '### Minor Changes',
          '- `tastyle`: New command.',
          '### Patch Changes',
          '- `@tastyle/react`: React fix.',
        ].join('\n\n'),
        prerelease: false,
        make_latest: 'true',
      },
      {
        ...REPO,
        tag_name: '@tastyle/eslint-plugin@4.1.0',
        target_commitish: 'abc123',
        name: '@tastyle/eslint-plugin@4.1.0',
        body: [
          '### Minor Changes',
          '- New rule.',
          '### Patch Changes',
          '- Rule fix.',
        ].join('\n\n'),
        prerelease: false,
        make_latest: 'false',
      },
    ]);
  });

  it('creates only the releases that are missing', async () => {
    releases.add('v4.0.0');

    const created = await run();
    expect(created.map((r) => r.tag_name)).toEqual([`${PLUGIN}@4.1.0`]);
    expect(await run()).toEqual([]);
  });

  it('still creates the others when one fails, and a second run completes it', async () => {
    const result = run({
      fail(tag) {
        if (tag === 'v4.0.0') throw new Error('Server Error');
      },
    });

    await expect(result).rejects.toThrow(
      'No GitHub release for v4.0.0: Server Error',
    );
    expect([...releases]).toEqual([`${PLUGIN}@4.1.0`]);

    const created = await run();
    expect(created.map((r) => r.tag_name)).toEqual(['v4.0.0']);
  });

  it('creates nothing when GitHub does not say what exists', async () => {
    const createRelease = vi.fn();
    const getReleaseByTag = async () => {
      throw Object.assign(new Error('Bad credentials'), { status: 401 });
    };
    const result = createReleases({
      github: { rest: { repos: { createRelease, getReleaseByTag } } },
      repo: REPO,
      sha: 'abc123',
      root,
    });

    await expect(result).rejects.toThrow('v4.0.0: Bad credentials');
    expect(createRelease).not.toHaveBeenCalled();
  });

  it.each([
    ['v4.8.3', 'true'],
    ['v4.10.0', 'false'],
  ])('when %s is the latest, v4.9.0 gets %s', async (tag, expected) => {
    write('packages/tastyle', 'tastyle', '4.9.0', '## 4.9.0');
    writeFixed('tastyle');
    releases.add(tag);
    latest = tag;

    const [release] = await run();
    expect(release).toMatchObject({
      tag_name: 'v4.9.0',
      make_latest: expected,
    });
  });

  it('marks a prerelease, which is never the latest', async () => {
    write('packages/tastyle', 'tastyle', '5.0.0-beta.1', '## 5.0.0-beta.1');
    writeFixed('tastyle');

    const [release] = await run();
    expect(release).toMatchObject({
      tag_name: 'v5.0.0-beta.1',
      prerelease: true,
      make_latest: 'false',
    });
  });
});

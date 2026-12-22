import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import createReleases, {
  changelogEntry,
  releaseTag,
} from './create-releases.mjs';

const TASTY = '@tenphi/tasty';
const PLUGIN = '@tenphi/eslint-plugin-tasty';
const CHANGELOG = `# Changelog

## 1.28.0

### Minor Changes

- New rule

## 1.27.1

- Older
`;

describe('createReleases', () => {
  let root;

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'tasty-releases-'));
    const plugin = join(root, 'packages/eslint-plugin');
    mkdirSync(plugin, { recursive: true });
    for (const [dir, name, changelog] of [
      [root, TASTY, '# @tenphi/tasty\n\n## 3.28.0\n\n- Faster\n'],
      [plugin, PLUGIN, CHANGELOG],
    ]) {
      writeFileSync(join(dir, 'package.json'), JSON.stringify({ name }));
      writeFileSync(join(dir, 'CHANGELOG.md'), changelog);
    }
  });

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  function release(packages, createRelease) {
    return createReleases({
      packages,
      github: { rest: { repos: { createRelease } } },
      repo: { owner: 'tenphi', repo: 'tasty' },
      sha: 'abc123',
      root,
    });
  }

  it('releases each package under its own tag, with its own notes', async () => {
    const calls = [];
    await release(
      [
        { name: PLUGIN, version: '1.28.0' },
        { name: TASTY, version: '3.28.0' },
      ],
      async (options) => calls.push(options),
    );

    expect(calls).toEqual([
      expect.objectContaining({
        tag_name: '@tenphi/eslint-plugin-tasty@1.28.0',
        target_commitish: 'abc123',
        body: '### Minor Changes\n\n- New rule',
        make_latest: 'false',
      }),
      expect.objectContaining({
        tag_name: 'v3.28.0',
        target_commitish: 'abc123',
        body: '- Faster',
        make_latest: 'true',
      }),
    ]);
  });

  it('still releases the others when one fails, and reports it', async () => {
    const tags = [];
    const result = release(
      [
        { name: PLUGIN, version: '1.28.0' },
        { name: TASTY, version: '3.28.0' },
      ],
      async ({ tag_name }) => {
        if (tag_name.includes('eslint')) throw new Error('already_exists');
        tags.push(tag_name);
      },
    );

    await expect(result).rejects.toThrow(
      'No GitHub release for @tenphi/eslint-plugin-tasty@1.28.0: already_exists',
    );
    expect(tags).toEqual(['v3.28.0']);
  });

  it('marks a prerelease, which is never the latest', async () => {
    const calls = [];
    await release([{ name: TASTY, version: '4.0.0-beta.1' }], async (options) =>
      calls.push(options),
    );

    expect(calls[0]).toMatchObject({ prerelease: true, make_latest: 'false' });
  });
});

it('reads one version of a changelog', () => {
  expect(changelogEntry(CHANGELOG, '1.27.1')).toBe('- Older');
  expect(changelogEntry(CHANGELOG, '1.27')).toBe('');
});

it('keeps the tag format of Tasty', () => {
  expect(releaseTag({ name: TASTY, version: '3.28.0' })).toBe('v3.28.0');
});

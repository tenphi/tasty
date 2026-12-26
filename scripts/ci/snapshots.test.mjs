import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { setSnapshotVersion, snapshotMessage } from './snapshots.mjs';

const VERSION = '0.0.0-snapshot.abc1234';

describe('setSnapshotVersion', () => {
  let root;

  function write(folder, manifest) {
    mkdirSync(join(root, folder), { recursive: true });
    writeFileSync(join(root, folder, 'package.json'), JSON.stringify(manifest));
  }

  function read(folder) {
    return JSON.parse(readFileSync(join(root, folder, 'package.json'), 'utf8'));
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'tasty-snapshots-'));
    write('packages/core', {
      name: 'core',
      version: '3.0.0',
      dependencies: { csstype: '^3.0.0' },
    });
    write('packages/plugin', {
      name: 'plugin',
      version: '1.0.0',
      peerDependencies: { core: '>=3.8.0', eslint: '>=9' },
      devDependencies: { core: 'workspace:*' },
    });
    // Not a package: a folder left behind by a build, for example.
    mkdirSync(join(root, 'packages/empty'));
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('gives all published packages one version and pins them to it', () => {
    write('packages/engine', {
      name: 'engine',
      version: '3.0.0',
      dependencies: { core: 'workspace:^' },
    });

    expect(setSnapshotVersion(VERSION, root)).toEqual([
      'core',
      'engine',
      'plugin',
    ]);
    expect(read('packages/engine')).toEqual({
      name: 'engine',
      version: VERSION,
      dependencies: { core: 'workspace:*' },
    });
    expect(read('packages/core')).toEqual({
      name: 'core',
      version: VERSION,
      dependencies: { csstype: '^3.0.0' },
    });
    expect(read('packages/plugin')).toMatchObject({
      version: VERSION,
      peerDependencies: { core: 'workspace:*', eslint: '>=9' },
    });
  });

  it('leaves a private package alone', () => {
    const manifest = {
      name: 'fixture',
      private: true,
      dependencies: { core: 'workspace:^' },
    };
    write('packages/fixture', manifest);

    expect(setSnapshotVersion(VERSION, root)).toEqual(['core', 'plugin']);
    expect(read('packages/fixture')).toEqual(manifest);
  });
});

it('lists every package in the comment', () => {
  const message = snapshotMessage({
    version: VERSION,
    packages: ['@scope/core', 'cli'],
  });

  expect(message).toContain(`\`pnpm add @scope/core@${VERSION}\``);
  expect(message).toContain(
    `[\`cli\`](https://www.npmjs.com/package/cli/v/${VERSION})`,
  );
});

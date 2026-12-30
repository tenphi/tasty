import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { publishedPackages, releaseGroup } from '../workspace.mjs';
import {
  catalogVersion,
  setCatalogVersion,
  targetVersion,
} from './bump-website.mjs';

// The packages of Tasty that the website lists
const GROUP = ['@tastyle/compiler', '@tastyle/react', 'tastyle'];
const PLUGIN = '@tastyle/eslint-plugin';
const GLAZE = '@tenphi/glaze';
const SNAPSHOT = '0.0.0-snapshot.abc1234';

const workspace = readFileSync('pnpm-workspace.yaml', 'utf8');

describe('the website catalog', () => {
  it('has Tasty in one version', () => {
    const versions = GROUP.map((name) => catalogVersion(workspace, name));

    expect(versions[0]).toMatch(/^\d+\.\d+\.\d+(-snapshot\.\w+)?$/);
    expect(new Set(versions).size).toBe(1);
  });

  it.each([[GROUP], [[PLUGIN]], [[GLAZE]]])('moves only %j', (names) => {
    const bumped = setCatalogVersion(workspace, names, '99.1.2');
    const changed = bumped
      .split('\n')
      .filter((line, index) => line !== workspace.split('\n')[index]);

    expect(names.map((name) => catalogVersion(bumped, name))).toEqual(
      names.map(() => '99.1.2'),
    );
    expect(changed).toHaveLength(names.length);
  });

  it('finds no package of another catalog', () => {
    expect(catalogVersion(workspace, 'react')).toBeUndefined();
    expect(setCatalogVersion(workspace, ['react'], '99.1.2')).toBe(workspace);
  });
});

describe('targetVersion', () => {
  const published = [
    '0.0.0-snapshot.abc1234',
    '0.0.0-stage',
    '0.0.0',
    '3.9.0',
    '3.27.1',
    '3.28.0-beta.1',
    '4.0.0',
    '3.10.0',
  ];

  it('takes the newest stable release of the same major', () => {
    expect(targetVersion('3.27.0', published)).toBe('3.27.1');
  });

  it('takes the newest stable release of any major from a snapshot', () => {
    expect(targetVersion(SNAPSHOT, published)).toBe('4.0.0');
  });

  it('stays on a snapshot while npm has no release', () => {
    expect(targetVersion(SNAPSHOT, published.slice(0, 3))).toBe(SNAPSHOT);
  });

  it('never downgrades', () => {
    expect(targetVersion('3.27.1', ['3.26.0', '3.27.0'])).toBe('3.27.1');
  });
});

describe('a run', () => {
  const placeholders = [SNAPSHOT, '0.0.0-stage', '0.0.0'];
  // The versions of the package.json files here: a run waits for them.
  const [tasty] = releaseGroup().map(({ manifest }) => manifest.version);
  const { version: plugin } = publishedPackages().find(
    ({ name }) => name === PLUGIN,
  ).manifest;
  const onSnapshot = setCatalogVersion(workspace, [...GROUP, PLUGIN], SNAPSHOT);

  let dir;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'bump-website-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  /** Runs the script with an `npm` that knows only these versions. */
  function run(yaml, versions, args = ['tasty']) {
    const file = (name) => join(dir, name);
    writeFileSync(file('pnpm-workspace.yaml'), yaml);
    writeFileSync(file('versions.json'), JSON.stringify(versions));
    writeFileSync(
      file('npm'),
      `#!${process.execPath}\nconsole.log(JSON.stringify(require('./versions.json')[process.argv[3]]));\n`,
    );
    chmodSync(file('npm'), 0o755);

    execFileSync(
      process.execPath,
      [resolve('scripts/ci/bump-website.mjs'), ...args],
      {
        cwd: dir,
        env: {
          ...process.env,
          PATH: dir + delimiter + process.env.PATH,
          GITHUB_OUTPUT: file('output'),
        },
      },
    );
    return {
      yaml: readFileSync(file('pnpm-workspace.yaml'), 'utf8'),
      output: readFileSync(file('output'), 'utf8'),
    };
  }

  const npmWith = (tastyVersions, pluginVersions) =>
    Object.fromEntries([
      ...releaseGroup().map(({ name }) => [
        name,
        [...placeholders, ...tastyVersions],
      ]),
      [PLUGIN, [...placeholders, ...pluginVersions]],
    ]);

  it('moves Tasty and its plugin from a snapshot to their releases', () => {
    const { yaml, output } = run(onSnapshot, npmWith([tasty], [plugin]));

    expect(yaml).toBe(
      setCatalogVersion(
        setCatalogVersion(workspace, GROUP, tasty),
        [PLUGIN],
        plugin,
      ),
    );
    expect(output).toBe(`moved=Tasty to ${tasty}, ${PLUGIN} to ${plugin}\n`);
  });

  it('takes only a version that every package of Tasty has', () => {
    const versions = npmWith([tasty], [plugin]);
    // The website doesn't list core, but its packages need it.
    for (const name of GROUP) versions[name].push('99.0.0');

    const { yaml } = run(onSnapshot, versions);
    expect(GROUP.map((name) => catalogVersion(yaml, name))).toEqual(
      GROUP.map(() => tasty),
    );
  });

  it('changes nothing when npm has nothing newer', () => {
    const current = setCatalogVersion(workspace, [GLAZE], '3.6.0');
    const { yaml, output } = run(current, { [GLAZE]: '3.6.0' }, ['glaze']);

    expect(yaml).toBe(current);
    expect(output).toBe('moved=\n');
  });
});

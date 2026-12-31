import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { findTastyDependents } from './tasty-dependents';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tasty-dependents-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true });
});

function writePackage(path: string, manifest: Record<string, string[]> = {}) {
  const lists = Object.entries(manifest).map(([field, names]) => [
    field,
    Object.fromEntries(names.map((name) => [name, '*'])),
  ]);
  mkdirSync(join(dir, path), { recursive: true });
  writeFileSync(
    join(dir, path, 'package.json'),
    JSON.stringify(Object.fromEntries(lists)),
  );
}

function link(target: string, path: string) {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  symlinkSync(join(dir, target), join(dir, path), 'junction');
}

describe('findTastyDependents', () => {
  it('finds packages that import Tasty, also through another package', () => {
    writePackage('', {
      dependencies: ['@tastyle/react', '@acme/pages', 'react'],
      devDependencies: ['kit-dev'],
    });
    writePackage('node_modules/@tastyle/react', {
      dependencies: ['@tastyle/core'],
      peerDependencies: ['react'],
    });
    writePackage('node_modules/@tastyle/core');
    writePackage('node_modules/react');
    // It doesn't name Tasty, and depends on a package that depends on it.
    writePackage('node_modules/@acme/pages', { dependencies: ['@acme/kit'] });
    writePackage('node_modules/@acme/kit', {
      dependencies: ['@acme/pages', 'react'],
      peerDependencies: ['@tastyle/react'],
    });
    writePackage('node_modules/kit-dev', { dependencies: ['@tastyle/core'] });

    expect(findTastyDependents(dir).sort()).toEqual([
      '@acme/kit',
      '@acme/pages',
      'kit-dev',
    ]);
  });

  it('follows the links of pnpm', () => {
    const store = 'node_modules/.pnpm';
    writePackage('app', { dependencies: ['pages'] });
    writePackage(`${store}/pages/node_modules/pages`, {
      dependencies: ['kit'],
    });
    writePackage(`${store}/kit/node_modules/kit`, {
      dependencies: ['@tastyle/react'],
    });
    link(`${store}/pages/node_modules/pages`, 'app/node_modules/pages');
    link(`${store}/kit/node_modules/kit`, `${store}/pages/node_modules/kit`);

    expect(findTastyDependents(join(dir, 'app')).sort()).toEqual([
      'kit',
      'pages',
    ]);
  });

  it('takes the manifest above a site without one', () => {
    writePackage('', { dependencies: ['kit'] });
    writePackage('node_modules/kit', { dependencies: ['@tastyle/react'] });
    mkdirSync(join(dir, 'site'));

    expect(findTastyDependents(join(dir, 'site/'))).toEqual(['kit']);
  });
});

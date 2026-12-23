import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  catalogVersion,
  setCatalogVersion,
  targetVersion,
} from './bump-website.mjs';

const workspace = readFileSync('pnpm-workspace.yaml', 'utf8');

describe('the website catalog', () => {
  // The packages `website-bump.yml` moves.
  it.each(['@tenphi/tasty', '@tenphi/glaze'])('moves only %s', (name) => {
    const installed = catalogVersion(workspace, name);
    const bumped = setCatalogVersion(workspace, name, '99.1.2');

    expect(installed).toMatch(/^\d+\.\d+\.\d+$/);
    expect(catalogVersion(bumped, name)).toBe('99.1.2');
    expect(setCatalogVersion(bumped, name, installed)).toBe(workspace);
    expect(bumped.split('\n').length).toBe(workspace.split('\n').length);
  });

  it('refuses a package it does not list', () => {
    expect(() => catalogVersion(workspace, 'react')).toThrow('react');
  });
});

describe('targetVersion', () => {
  it('takes the newest stable release of the same major', () => {
    const published = [
      '3.9.0',
      '3.27.1',
      '3.28.0-beta.1',
      '4.0.0',
      '0.0.0-snapshot.abc1234',
      '3.10.0',
    ];
    expect(targetVersion('3.27.0', published)).toBe('3.27.1');
  });

  it('never downgrades', () => {
    expect(targetVersion('3.27.1', ['3.26.0', '3.27.0'])).toBe('3.27.1');
  });
});

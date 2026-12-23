/**
 * `tastyle migrate` against the published Tasty 3 and the packages of today:
 * every entry and every export has to be somewhere in v4, or in the report.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import ts from 'typescript';

import {
  PLUGIN,
  renameEntry,
} from '../packages/tastyle/bin/migrate/entries.mjs';
import { NEEDED } from '../packages/tastyle/bin/migrate/packages.mjs';
import {
  REMOVED_EXPORTS,
  replacementOf,
} from '../packages/tastyle/bin/migrate/removed-exports.mjs';

const ROOT = resolve(__dirname, '..');
const V3 = resolve(ROOT, 'node_modules/tasty-v3');

function readManifest(folder: string) {
  return JSON.parse(readFileSync(resolve(folder, 'package.json'), 'utf8'));
}

/** Entry of Tasty 3 → the names it exports, types included. */
function readV3(): Map<string, string[]> {
  const entries = Object.entries<{ types?: string }>(readManifest(V3).exports)
    .filter(([, target]) => target.types)
    .map(([key, target]) => ({
      name: `@tenphi/tasty${key.slice(1)}`,
      file: resolve(V3, target.types!),
    }));
  const program = ts.createProgram({
    rootNames: entries.map(({ file }) => file),
    options: {
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      skipLibCheck: true,
      types: [],
    },
  });
  const checker = program.getTypeChecker();
  return new Map(
    entries.map(({ name, file }) => {
      const symbol = checker.getSymbolAtLocation(program.getSourceFile(file)!);
      const names = symbol
        ? checker.getExportsOfModule(symbol).map((item) => item.getName())
        : [];
      return [name, names];
    }),
  );
}

/** The same for today's packages, from the snapshot that public-api.test.ts checks. */
function readV4(): Map<string, string[]> {
  const snapshot = readFileSync(
    resolve(__dirname, '__snapshots__/public-api.md'),
    'utf8',
  );
  return new Map(
    snapshot
      .split(/^## /m)
      .slice(1)
      .map((section) => {
        const [entry, ...lines] = section.split('\n');
        const names = lines.flatMap(
          (line) => /^(?:value|type)\S*\s+(\S+)$/.exec(line)?.[1] ?? [],
        );
        return [entry, names];
      }),
  );
}

describe('tastyle migrate and the exports of Tasty', () => {
  const v3 = readV3();
  const v4 = readV4();

  it('reads both versions', () => {
    expect(v3.get('@tenphi/tasty')).toContain('tasty');
    expect(v4.get('@tastyle/react')).toContain('tasty');
  });

  it('sends every entry of Tasty 3 to one that exists', () => {
    const missing = [...v3.keys()].filter(
      (entry) => !v4.has(renameEntry(entry)!),
    );
    expect(missing).toEqual([]);
  });

  it('reports every export that is not in the new entry', () => {
    const silent = [...v3].flatMap(([entry, names]) => {
      const target = v4.get(renameEntry(entry)!) ?? [];
      return names
        .filter((name) => !target.includes(name) && !replacementOf(name, entry))
        .map((name) => `${entry}: ${name}`);
    });
    expect(silent).toEqual([]);
  });

  it('reports only names that Tasty 3 had', () => {
    const names = new Set([...v3.values()].flat());
    expect(
      [...REMOVED_EXPORTS.keys()].filter((name) => !names.has(name)),
    ).toEqual([]);
  });

  it('reports no export that is still there', () => {
    const names = new Set(
      // Only the other packages of Tasty use the internal entries.
      [...v4].flatMap(([entry, names]) =>
        entry.includes('/internal/') ? [] : names,
      ),
    );
    expect(
      [...REMOVED_EXPORTS.keys()].filter((name) => names.has(name)),
    ).toEqual([]);
  });

  it('writes the name of the ESLint plugin', () => {
    const plugin = readManifest(resolve(ROOT, 'packages/eslint-plugin'));
    expect(plugin.name).toBe(PLUGIN);
  });

  it('asks for the versions that the packages need', () => {
    const needed = ['react', 'compiler', 'eslint-plugin'].flatMap((name) =>
      Object.entries<string>(
        readManifest(resolve(ROOT, 'packages', name)).peerDependencies,
      ).filter(([peer]) => ['react', 'next', 'eslint'].includes(peer)),
    );
    for (const [peer, range] of needed) {
      expect(`${peer} ${range}`).toMatch(
        new RegExp(
          `^${peer} (\\^|>=)${NEEDED[peer as keyof typeof NEEDED]}\\.`,
        ),
      );
    }
  });
});

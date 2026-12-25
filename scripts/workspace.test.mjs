import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

import { publishedPackages } from './workspace.mjs';

// npm rejects a package with provenance from another repository, and a new
// scoped package that doesn't say it is public. Both show only on `main`.
it.each(publishedPackages())('$name can be published', ({ dir, manifest }) => {
  expect(manifest).toMatchObject({
    repository: {
      url: 'git+https://github.com/tenphi/tasty.git',
      directory: `packages/${basename(dir)}`,
    },
    publishConfig: { access: 'public', provenance: true },
  });
});

/** The items of a list in a YAML file, without its comments. */
function yamlList(file, key) {
  const [, list] = readFileSync(file, 'utf8').split(`\n${key}:\n`);
  return list
    .match(/^(?: +(?:- .*|#.*)\n)*/)[0]
    .split('\n')
    .filter((line) => line.trim().startsWith('- '))
    .map((line) => line.trim().slice(2).replaceAll("'", ''));
}

// A new release of another maintainer waits 14 days. The website and a fix must
// not wait for our own.
it.each([
  ['pnpm-workspace.yaml', 'minimumReleaseAgeExclude'],
  ['.github/dependabot.yml', '      exclude'],
])('%s lets the packages of this repository in at once', (file, key) => {
  const allowed = yamlList(file, key);
  const waiting = publishedPackages()
    .map(({ name }) => name)
    .filter((name) => !allowed.includes(name.replace(/\/.+/, '/*')));

  expect(waiting).toEqual([]);
});

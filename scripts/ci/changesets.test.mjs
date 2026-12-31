import { readdirSync, readFileSync } from 'node:fs';

import { publishedPackages } from '../workspace.mjs';

// `changeset version` fails on a package it doesn't find. It runs only on
// `main`, so a wrong name would stop the releases after the merge.
describe('the names in .changeset/', () => {
  const published = publishedPackages().map(({ name }) => name);
  const changesets = readdirSync('.changeset').filter(
    (file) => file.endsWith('.md') && file !== 'README.md',
  );

  it('are published packages in config.json', () => {
    const config = JSON.parse(readFileSync('.changeset/config.json', 'utf8'));
    const names = [config.fixed, config.linked, config.ignore].flat(2);

    expect(published).toEqual(expect.arrayContaining(names));
  });

  it.each(changesets)('are published packages in %s', (file) => {
    const [, header] = readFileSync(`.changeset/${file}`, 'utf8').split(
      /^---$/m,
    );
    const names = [...header.matchAll(/^(['"]?)(.+)\1:/gm)].map(
      ([, , name]) => name,
    );

    expect(published).toEqual(expect.arrayContaining(names));
  });
});

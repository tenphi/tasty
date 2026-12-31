/**
 * Every link of the published READMEs and docs to a file of this repository
 * leads to one, and to a heading that the page has. A link with the address of
 * the file on GitHub counts too.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const ROOT = resolve(__dirname, '..');
const ON_GITHUB = 'https://github.com/tenphi/tasty/(?:blob|tree)/main/';

const pages = readdirSync(join(ROOT, 'packages')).flatMap((name) => {
  const folder = join(ROOT, 'packages', name);
  const docs = join(folder, 'docs');
  const files = existsSync(docs)
    ? readdirSync(docs, { recursive: true, encoding: 'utf8' })
    : [];

  return ['README.md', ...files.map((file) => join('docs', file))]
    .filter((file) => /\.(md|txt)$/.test(file))
    .map((file) => join(folder, file))
    .filter((file) => existsSync(file));
});

/** A `#` line and a link in a block of code are code. */
function withoutBlocks(markdown: string): string {
  return markdown.replace(/^( *)(```|~~~)[\s\S]*?^\1\2/gm, '');
}

/** The links to files: `page.md`, `page.md#heading`, `#heading`. */
function linksOf(page: string): string[] {
  const text = withoutBlocks(readFileSync(page, 'utf8'));

  return [...text.replace(/`[^`\n]*`/g, '').matchAll(/\]\(([^)\s]+)[^)]*\)/g)]
    .map(([, link]) => link.replace(new RegExp(`^${ON_GITHUB}`), `${ROOT}/`))
    .filter((link) => !/^[a-z]+:/.test(link));
}

/** The ids that GitHub gives to the headings of a page. */
function headingsOf(page: string): Set<string> {
  const ids = new Set<string>();
  const text = withoutBlocks(readFileSync(page, 'utf8'));

  for (const [, heading] of text.matchAll(/^#{1,6} +(.+)$/gm)) {
    const id = heading
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-');
    let unique = id;
    for (let i = 1; ids.has(unique); i++) unique = `${id}-${i}`;
    ids.add(unique);
  }
  return ids;
}

function isBroken(page: string, link: string): boolean {
  const [path, heading] = link.split('#');
  const target = path ? resolve(dirname(page), path) : page;

  return (
    !existsSync(target) ||
    (Boolean(heading) &&
      target.endsWith('.md') &&
      !headingsOf(target).has(heading))
  );
}

it.each(pages.map((page) => [relative(ROOT, page), page]))(
  'the links of %s lead somewhere',
  (_name, page) => {
    expect(linksOf(page).filter((link) => isBroken(page, link))).toEqual([]);
  },
);

it('the old address CHANGELOG.md leads to the one of each version', () => {
  const page = join(ROOT, 'CHANGELOG.md');

  expect(readFileSync(page, 'utf8')).toContain(
    '](https://github.com/tenphi/tasty/blob/v3.27.1/CHANGELOG.md)',
  );
  expect(linksOf(page).map((link) => resolve(ROOT, link))).toEqual([
    join(ROOT, 'packages/react/CHANGELOG.md'),
  ]);
});

// npm shows the README of Tasty 3 with links to `docs/` on the default branch,
// and nobody can change a published README. Its documentation is installed for
// the tests of `tastyle migrate`.
const TASTY_3_DOCS = join(ROOT, 'node_modules/tasty-v3/docs');

it.each(readdirSync(TASTY_3_DOCS).filter((name) => /\.(md|txt)$/.test(name)))(
  'the old address docs/%s leads to the page of each version',
  (name) => {
    const page = join(ROOT, 'docs', name);

    expect(existsSync(page)).toBe(true);
    expect(readFileSync(page, 'utf8')).toContain(
      `](https://github.com/tenphi/tasty/blob/v3.27.1/docs/${name})`,
    );
    expect(linksOf(page).map((link) => resolve(dirname(page), link))).toEqual([
      join(ROOT, 'packages/tastyle/docs', name),
    ]);
    expect(linksOf(page).filter((link) => isBroken(page, link))).toEqual([]);
  },
);

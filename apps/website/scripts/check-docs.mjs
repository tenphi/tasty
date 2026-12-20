import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import { join } from 'node:path';

// Baseline before the guides moved out of the package README. A heading can
// change its title or destination while the old URL still works.
const read = (path) => readFileSync(path, 'utf8');
const bookmarks = JSON.parse(read('docs/bookmarks.json'));
let checked = 0;
for (const [page, ids] of Object.entries(bookmarks)) {
  const html = read(`out/docs/${page}.html`);
  for (const id of ids) {
    assert.ok(html.includes(`id="${id}"`), `Lost bookmark ${page}#${id}`);
    checked++;
  }
}

// The package README and directory serve links from other package pages.
// Every guide and every other top-level reference needs a navigation entry.
const index = read('out/docs/llms.txt');
const pages = readdirSync('docs/pages').filter((name) => name.endsWith('.mdx'));
const references = readdirSync('node_modules/@tenphi/tasty/docs').filter(
  (name) =>
    name.endsWith('.md') && name !== 'README.md' && name !== 'ai-agents.md',
);
for (const page of [...pages, ...references]) {
  const slug = page.replace(/\.mdx?$/, '').replace(/^index$/, '');
  const url = `https://tasty.style/docs/${slug}`;
  assert.ok(index.includes(`](${url})`), `Missing from docs index: ${page}`);
  const html = read(`out/docs/${slug || 'index'}.html`);
  for (const [, target] of html.matchAll(
    /href="https:\/\/tasty\.style\/playground#([\w-]+)"/g,
  )) {
    assert.ok(
      existsSync(`out/playground/preview/${target}.html`),
      `Broken Playground link on ${page}: ${target}`,
    );
  }
}

// A call to /zero configure() in the Astro process silently turns Cookbook's
// responsive aliases into attributes. Check the actual exported stylesheets.
for (const file of readdirSync('out/docs/_astro').filter((name) =>
  name.endsWith('.css'),
)) {
  assert.doesNotMatch(
    read(`out/docs/_astro/${file}`),
    /\[data-(?:md|lg|prose-block)\]/,
    `Lost Cookbook state aliases in ${file}`,
  );
}

// Exercise the standalone example exactly as copied, outside the app setup.
const dir = mkdtempSync('docs/.receipt-');
try {
  const script = join(dir, 'build-css.mjs');
  copyFileSync('docs/examples/build-css.mjs', script);
  execFileSync(process.execPath, [script]);
  const css = read(join(dir, 'receipt.css'));
  for (const piece of [
    '@property',
    '--accent-color:',
    '.receipt',
    'padding: 16px',
    'border: 1px solid',
    '[data-pending]',
  ]) {
    assert.ok(css.includes(piece), `Missing receipt output: ${piece}`);
  }
} finally {
  rmSync(dir, { recursive: true });
}
console.log(
  `Checked ${pages.length} guides, ${references.length} references, ${checked} bookmarks and standalone CSS.`,
);

/**
 * Every rule has a page in `docs/rules/`, which `meta.docs.url` links and the
 * harness's docs index lists. The pages are plain Markdown; these tests keep
 * them in step with the rules and the presets.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Linter } from 'eslint';

import plugin from './index';
import { recommended, strict } from './configs';
import { rulePage } from './create-rule';

const ROOT = join(__dirname, '..');
const DOCS = join(ROOT, 'docs/rules');

const rules = Object.keys(plugin.rules);
const pages = readdirSync(DOCS)
  .filter((name) => name.endsWith('.md'))
  .map((name) => name.slice(0, -'.md'.length));
const read = (name: string) => readFileSync(join(DOCS, `${name}.md`), 'utf8');

/** What the page's `**Presets:**` line must say, from `src/configs.ts`. */
function expectedPresets(name: string): string {
  const severity = (value: unknown) =>
    value === 'error' || value === 2 ? 'error' : 'warning';
  const inRecommended = recommended[`tasty/${name}`];
  const inStrict = strict[`tasty/${name}`];
  if (inRecommended && inStrict) {
    return `${severity(inRecommended)} in recommended and strict.`;
  }
  if (inStrict) return `${severity(inStrict)} in strict.`;
  return 'none. Turn it on in your config.';
}

describe('rule pages', () => {
  it('has a page for every rule', () => {
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) expect(pages, rule).toContain(rule);
  });

  it('names an existing rule on every page', () => {
    for (const page of pages) expect(rules, page).toContain(page);
  });

  it('links each rule to its page in the installed version', () => {
    const { name: packageName, version } = plugin.meta;
    for (const [name, rule] of Object.entries(plugin.rules)) {
      // The tag that `scripts/ci/create-releases.mjs` gives a release.
      expect(rule.meta.docs?.url).toBe(
        `https://github.com/tenphi/tasty/blob/${packageName}@${version}/packages/eslint-plugin/docs/rules/${name}.md`,
      );
    }
  });

  it('links a snapshot, which has no tag, to its commit', () => {
    expect(rulePage('valid-value', '0.0.0-snapshot.1234abc')).toBe(
      'https://github.com/tenphi/tasty/blob/1234abc/packages/eslint-plugin/docs/rules/valid-value.md',
    );
  });

  it.each(rules)('%s: titles the page with the rule ID', (name) => {
    expect(read(name).split('\n')[0]).toBe(`# tasty/${name}`);
  });

  it.each(rules)('%s: states the presets and the fix', (name) => {
    const line = read(name)
      .split('\n')
      .find((l) => l.startsWith('**Presets:**'));
    const match = line?.match(/^\*\*Presets:\*\* (.+?) \*\*Fix:\*\* (.+)$/);

    expect(match, `${name}: a "**Presets:** … **Fix:** …" line`).toBeTruthy();
    expect(match![1]).toBe(expectedPresets(name));

    const { meta } = plugin.rules[name as keyof typeof plugin.rules];
    const fix = match![2];
    if (meta.fixable) expect(fix).toMatch(/autofix/);
    if (meta.hasSuggestions) expect(fix).toMatch(/suggestion/);
    if (!meta.fixable && !meta.hasSuggestions) expect(fix).toBe('none.');
  });

  it('links to the page for Tasty 3 where an example has a key of Tasty 4', () => {
    // The rules of that plugin link to the pages on `main`.
    const old = pages.filter((page) => /[{,\s]__?: /.test(read(page)));
    for (const page of old) {
      expect(read(page), page).toContain(
        `](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/${page}.md)`,
      );
    }
    expect(old.length).toBeGreaterThan(20);
  });

  it('links between pages only to files that exist', () => {
    for (const page of pages) {
      const links = [...read(page).matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)]
        .map((m) => m[1])
        .filter((link) => !/^[a-z]+:/.test(link));
      for (const link of links) {
        expect(existsSync(join(DOCS, link)), `${page}: ${link}`).toBe(true);
      }
    }
  });

  // Tasty's own code gives these texts, so a change there can outdate a page.
  it.each([
    'no-nested-selector',
    'no-nested-state-map',
    'valid-color-token',
    'valid-default-state-order',
    'valid-directional-modifier',
    'valid-state-definition',
    'valid-state-key',
    'valid-styles-structure',
    'valid-value',
  ])('%s: quotes what the rule says', (name) => {
    const config = {
      plugins: { tasty: plugin },
      rules: { [`tasty/${name}`]: 'error' },
    } as never;
    for (const [, block] of read(name).matchAll(/^```js\n([^]*?)^```/gm)) {
      // A block is code, or a list of styles.
      const styles = block.match(/^['"\w$#@-]+: (?:\{\n[^]*?^\}|.*)/gm);
      const codes = styles?.map((style) => `tasty({ styles: { ${style}\n} });`);
      const said = (codes ?? [block]).flatMap((code) =>
        new Linter()
          .verify(
            `import { configure, tasty, tastyStatic } from '@tastyle/react';\n${code}`,
            config,
          )
          .map(({ message }) => message),
      );
      for (const [, quote] of block.matchAll(/\/\/ ❌ (.*?)\.?$/gm)) {
        expect(
          said.some((message) => message.includes(quote)),
          quote,
        ).toBe(true);
      }
    }
  });

  it('lists every page in the SPECIFICATION.md index', () => {
    const spec = readFileSync(join(ROOT, 'SPECIFICATION.md'), 'utf8');
    for (const rule of rules) {
      expect(spec, rule).toContain(
        `[\`tasty/${rule}\`](docs/rules/${rule}.md)`,
      );
    }
  });
});

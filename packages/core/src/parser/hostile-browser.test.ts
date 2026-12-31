/**
 * A value can come from a user of the app, and no value may end the rule that it
 * is in. Only the browser knows where a rule ends, so it reads each value here,
 * with another rule after it.
 */
import { computeStylesWith } from '../compute-styles';
import { createServerStyleCollector } from '../ssr/collector';
import type { Styles } from '../styles/types';
import { createRandom } from '../test/state-oracle';

/** What is on a page from a server, besides the rules of the class and Tasty. */
function readPage(styles: Styles): string[] {
  const collector = createServerStyleCollector();
  computeStylesWith(styles, undefined, { getCollector: () => collector });

  // The parser of HTML comes first. It changes a `\r` and a `\0`.
  const page = new DOMParser().parseFromString(
    `<style>${collector.getCSS()}\n.last { color: red }</style>`,
    'text/html',
  );
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(page.querySelector('style')!.textContent!);

  const found = Array.from(page.body.childNodes, (node) => node.nodeName);
  for (const rule of sheet.cssRules) {
    if (!(rule instanceof CSSStyleRule)) continue;
    const isOwn = /^(\.t|:root)/.test(rule.selectorText);
    if (!isOwn || rule.cssRules.length) found.push(rule.selectorText);
  }
  return found;
}

const PARTS = [
  ...['url(', 'URL(', 'u\\72l(', '\\75 rl(', '\\url(', 'éurl(', '→url('],
  ...['#url(', '\u00a0url(', '\\(url(', 'calc(', '(', 'f(', 'if(', '[', '{'],
  ...['"', "'", ')', ']', '}', ';', '\\', '\\"', '\\)', '\\\n', '\\7d '],
  ...['/*', '*/', '/', '\n', '\r', '\f', '\v', '\u00a0', ' ', ' ', 'a', '1px'],
  ...['$x', '#a', ',', '}h{}', '</style>', '<!--', '\0'],
];

describe('a hostile value', () => {
  it.each([
    'url(a.png)}body{display:none}',
    'url(a"b)}body{display:none}x{y:")',
    'URL(\u00a0")}body{display:none}x{y:")',
    'u\\72 l(")}body{display:none}x{y:")',
    '"a"}body{display:none}"b"',
    '"a\rb}body{display:none}x{y:"',
    '"</style><script>alert(1)</script>"',
    '\\7d  url({a)',
    'calc(1px /*)',
    'calc(1px\\\n)',
    'f({)',
  ])('stays in its rule: %j', (value) => {
    expect(
      readPage({ $value: value, image: value, fontFamily: value }),
    ).toEqual(['.last']);
  });

  it.each(['a{', 'a"', 'a(', 'a\\', 'a\nb', '"}body{}"'])(
    'stays in its rule as the name of a token or a font: %j',
    (name) => {
      const styles = {
        [`$${name}`]: '1px',
        [`#${name}`]: 'red',
        '@font-face': { [name]: { src: 'url(a.woff2)' } },
      };
      expect(readPage(styles as Styles)).toEqual(['.last']);
    },
  );

  it('stays in its rule, whatever it is made of', () => {
    const random = createRandom(7);

    for (let i = 0; i < 1500; i++) {
      let value = '';
      for (let n = random() * 8; n > 0; n--) {
        value += PARTS[Math.floor(random() * PARTS.length)];
      }
      expect([value, ...readPage({ $value: value, width: value })]).toEqual([
        value,
        '.last',
      ]);
    }
  });
});

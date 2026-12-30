import { joinCSS, splitImports } from './raw-css';

it.each([
  ['', ''],
  ['', '.a { color: red }'],
  ['', '.a { content: "@import x;" }'],
  ['', '/* @import "a.css"; */ .a {}'],
  ['', '@layer a, b; .a {}'],
  ['/** a * b **/ @import "a.css";', ' /* c */ .a {}'],
  ['', '@layer a { .a {} } @import "a.css";'],
  ['@import "a.css";', ''],
  ['@import "a;b.css" screen;', ' .a {}'],
  ["@import 'a.css';\n@import 'b.css';", '\n@layer c;'],
  [
    '@import url(https://a.b/css2?family=A:wght@400;700&family=B) layer(c);',
    '.a {}',
  ],
  ['@import url("a.css?b=f(1);") c;@import url(\'d)\');', '.a {}'],
  [
    '\n/* a; */ @charset "utf-8"; @layer a, b;\n@IMPORT url("a.css") supports((a: b) and (c: d));',
    '\n.a {}',
  ],
])('splits %j from %j', (imports, rest) => {
  expect(splitImports(imports + rest)).toEqual([imports, rest]);
});

it('ends the last @import', () => {
  expect(splitImports('@import "a.css"')).toEqual(['@import "a.css";', '']);
  expect(splitImports('@import url(a.css)\n')).toEqual([
    '@import url(a.css)\n;',
    '',
  ]);
});

it('is fast with many comments', () => {
  const css = '/* a */\n'.repeat(5000) + '.a {}';
  expect(splitImports(css)).toEqual(['', css]);
});

it('joins CSS with the imports first', () => {
  expect(
    joinCSS(['.a {}', '', '@import "b.css"; .b {}', '@import "c.css"']),
  ).toBe('@import "b.css";\n@import "c.css";\n.a {}\n .b {}');
  expect(joinCSS([])).toBe('');
});

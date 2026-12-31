import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './static-valid-selector.js';

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 2024, sourceType: 'module' },
});

const wrap = (selector: string) => `
        import { tastyStatic } from '@tastyle/compiler/static';
        tastyStatic(${selector}, { fill: '#a' });
      `;

tester.run('static-valid-selector', rule, {
  valid: [
    // The first argument can be styles to extend.
    wrap('BASE'),
    ...[
      'body',
      '.Foo_bar__baz--x',
      '#root > h1 + * ~ .b',
      ':root, :host(.a), ::selection',
      'html:has(> body) li:nth-child(2n + 1)',
      '.a:not(.b, .c)::part(d)',
      // Brackets, commas and braces in a string are text.
      '[title="("]',
      '[title=")]"], [data-x="a, b{"]',
      '[data-x="1"], [data-x="=1"], [data-x=a1]',
      // Names that CSS allows.
      '.café',
      '.--x',
      '.-a',
      'svg|a',
      'my-element',
      '&',
      // Escapes.
      '.sm\\:w-1\\/2',
      '.\\31 a',
      '.a\\>',
      '/* card */ .card /* title */',
    ].map((selector) => wrap(JSON.stringify(selector))),
  ],
  invalid: [
    {
      code: wrap('getSelector()'),
      errors: [{ messageId: 'selectorNotString' }],
    },
    ...[
      ['', 'Selector cannot be empty'],
      ['/* card */', 'Selector cannot be empty'],
      ['.a, ', 'A selector next to a comma is empty'],
      ['.a,,.b', 'A selector next to a comma is empty'],
      ['.a{', "'.a{' is not a valid name"],
      ['.a}', "'.a}' is not a valid name"],
      ['.a:hover{', "':hover{' is not a valid name"],
      ['1a', "'1a' is not a valid name"],
      ['.1a', "'.1a' is not a valid name"],
      ['#', "'#' is not a valid name"],
      ['a % b', "'%' is not a valid name"],
      ['@media print', "'@media' is not a valid name"],
      ['> a', "Nothing on one side of '>'"],
      ['a > ', "Nothing on one side of '>'"],
      ['a > > b', "Nothing on one side of '>'"],
      ['a >> b', 'Unexpected >>'],
      ['[data-x=1]', 'The value in [data-x=1] needs quotes'],
      ['a "b"', 'Unexpected "b"'],
      ['(]', 'Expected a closing parenthesis.'],
      ['.a)', 'Expected an opening parenthesis.'],
      ['.card[', 'Expected a closing square bracket.'],
    ].map(([selector, reason]) => ({
      code: wrap(JSON.stringify(selector)),
      errors: [{ messageId: 'invalidSelector' as const, data: { reason } }],
    })),
  ],
});

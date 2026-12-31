/** The CSS of the queries in state keys. */

import type { Styles } from '../styles/types';

import { clearPipelineCache, renderStyles } from '.';

beforeEach(() => clearPipelineCache());

function atRules(key: string): string[] | undefined {
  return renderStyles({ color: { [key]: 'red' } } as Styles, '.t')[0].atRules;
}

it.each([
  // Media types
  ['@media(print)', '@media print'],
  ['@media( screen )', '@media screen'],
  ['@media(all)', '@media all'],
  ['@media(speech)', '@media speech'],
  ['@media:print', '@media print'],
  ['!@media(print)', '@media not print'],
  // Features and ranges
  ['@media(hover)', '@media (hover)'],
  ['@media(hover:none)', '@media (hover: none)'],
  ['@media(w<40x)', '@media (width < 320px)'],
  ['@media(900px > w >= 600px)', '@media (600px <= width < 900px)'],
  ['@media(aspect-ratio>16/9)', '@media (aspect-ratio > 16/9)'],
  ['@media((w < 600px))', '@media (width < 600px)'],
  [
    '@media((w < 600px) and (hover: none))',
    '@media ((width < 600px) and (hover: none))',
  ],
  // Container queries
  ['@(card, w < 40x)', '@container card (width < 320px)'],
  ['@(orientation: portrait)', '@container (orientation: portrait)'],
  ['@(scroll-state(stuck: top))', '@container scroll-state(stuck: top)'],
  [
    '@(card, ($kind=danger) and (not (w < 40x)))',
    '@container card ((style(--kind: danger)) and (not (width < 320px)))',
  ],
  // Style queries
  ['@($size=2x)', '@container style(--size: 16px)'],
  ['@($size=16px)', '@container style(--size: 16px)'],
  ['@($size=2XL)', '@container style(--size: 2xl)'],
  ['@($variant=Danger)', '@container style(--variant: Danger)'],
  ['@($accent=#purple)', '@container style(--accent: var(--purple-color))'],
  ['@($size=$other)', '@container style(--size: var(--other))'],
  ['@($size="2x")', '@container style(--size: 2x)'],
  ['@($size)', '@container style(--size)'],
  // Feature queries
  ['@supports(display:grid)', '@supports (display: grid)'],
  ['@supports($, :has(*))', '@supports selector(:has(*))'],
  [
    '@supports((display: grid) or ($, :has(*)))',
    '@supports ((display: grid) or (selector(:has(*))))',
  ],
])('%s is %s', (key, css) => {
  expect(atRules(key)).toEqual([css]);
});

// `@media (width < 600px) and print` is not valid, and `not print and (…)`
// negates both.
it.each([
  [
    '@media(w < 600px) & @media(print)',
    ['@media (width < 600px)', '@media print'],
  ],
  [
    '!@media(print) & @media(hover) & @media(w < 600px)',
    ['@media (hover) and (width < 600px)', '@media not print'],
  ],
  [
    '!@media(speech) & !@media(print)',
    ['@media not print', '@media not speech'],
  ],
])('%s has an at-rule for each media type', (key, expected) => {
  expect(atRules(key)).toEqual(expected);
});

it('joins queries with one name, and unnamed ones about one feature', () => {
  expect(
    atRules(
      '@(w > 1x) & !@(w > 40x) & !@($kind=a) & !@($size) & ' +
        '@(card, w > 1x) & @(card, $kind=a)',
    ),
  ).toEqual([
    '@container (8px < width <= 320px)',
    '@container (not style(--kind: a)) and (not style(--size))',
    '@container card (width > 8px) and style(--kind: a)',
  ]);
});

it('compares style queries by the value they read', () => {
  // `2x` and `16px` are one state, so nothing is left of the first key.
  const rules = renderStyles(
    { order: { '@($size=2x)': '1', '@($size=16px)': '2' } },
    '.t',
  );

  expect(rules).toHaveLength(1);
  expect(rules[0].declarations).toBe('order: 2;');
});

it('writes one rule for a query that several styles share', () => {
  const query = '@(card, w < 40x)';
  const rules = renderStyles(
    {
      padding: '2x',
      paddingTop: { [query]: '1x' },
      paddingBottom: { [query]: '1x' },
      paddingLeft: { [query]: '1x' },
    },
    '.t',
  );

  expect(rules.map((rule) => rule.declarations)).toEqual([
    'padding: 16px;',
    'padding: 8px 16px 8px 8px;',
  ]);
});

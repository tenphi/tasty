import type { Styles } from '../styles/types';

import { renderStyles } from './index';
import { setWarningHandler } from './warnings';

/** The selectors of the sub-element `Cell` with this `$`, and the warnings. */
function select($: string): { selectors: string[]; warnings: string[] } {
  const warnings: string[] = [];
  const restore = setWarningHandler(({ code, message }) => {
    expect(code).toBe('INVALID_SELECTOR_AFFIX');
    warnings.push(message);
  });
  const rules = renderStyles({ Cell: { $, order: 1 } }, '.t');
  restore();
  return { selectors: rules.map((rule) => rule.selector), warnings };
}

const cell = '[data-element="Cell"]';
const body = '[data-element="Body"]';
const row = '[data-element="Row"]';

describe('the selector `$` of a sub-element', () => {
  it.each([
    // This sub-element goes after a combinator at the end.
    ['', `.t ${cell}`],
    ['>', `.t > ${cell}`],
    ['>Body>', `.t > ${body} > ${cell}`],
    ['>  Body  >  Row >', `.t > ${body} > ${row} > ${cell}`],
    ['h1 >', `.t h1 > ${cell}`],
    ['> Row +', `.t > ${row} + ${cell}`],
    ['> @ +', `.t > ${cell} + ${cell}`],
    // Its own name and `@` stand for it.
    ['> Cell', `.t > ${cell}`],
    ['> Body Cell::after', `.t > ${body} ${cell}::after`],
    ['> @ > span', `.t > ${cell} > span`],
    ['Row:has(> @)', `.t ${row}:has(> ${cell})`],
    // After the name of another one, it is a descendant.
    ['> Body > Row', `.t > ${body} > ${row} ${cell}`],
    ['Body.active', `.t ${body}.active`],
    // Anything else is the whole selector.
    ['*', '.t *'],
    ['h1 *', '.t h1 *'],
    ['> my-tag', '.t > my-tag'],
    ['svg > linearGradient', '.t svg > linearGradient'],
    ['a:is(Row, .x)::before', `.t a:is(${row}, .x)::before`],
    ['li:nth-child(2n + 1)', '.t li:nth-child(2n + 1)'],
    ['[title="A > B, @"]', '.t [title="A > B, @"]'],
  ])('reads %j', ($, selector) => {
    expect(select($)).toEqual({ selectors: [selector], warnings: [] });
  });

  it.each([
    ['h1.active', '.t h1.active'],
    ['h1 .active', '.t h1 .active'],
    ['h1  .active', '.t h1 .active'],
    ['h1\n.active', '.t h1 .active'],
    ['Body.active', `.t ${body}.active`],
    ['Body .active', `.t ${body} .active`],
    ['ul[role]', '.t ul[role]'],
    ['ul [role]', '.t ul [role]'],
    ['.a.b', '.t .a.b'],
    ['.a .b', '.t .a .b'],
    ['> h1:hover', '.t > h1:hover'],
    ['> h1 :hover', '.t > h1 :hover'],
    ['h1 ::before', '.t h1 ::before'],
    ['a:not(.x) .b', '.t a:not(.x) .b'],
    ['>@.active', `.t > ${cell}.active`],
    ['> @ .active', `.t > ${cell} .active`],
    ['@::before', `.t ${cell}::before`],
    ['@ [disabled]', `.t ${cell} [disabled]`],
  ])('keeps the spaces of %j', ($, selector) => {
    expect(select($)).toEqual({ selectors: [selector], warnings: [] });
  });

  it.each([
    ['&::before', '.t::before'],
    ['&:hover > a', '.t:hover > a'],
    ['&.x', '.t.x'],
    ['& .x', '.t .x'],
    ['&[data-x] h1', '.t[data-x] h1'],
    ['& h1', '.t h1'],
    ['& > h1', '.t > h1'],
    ['&>', `.t > ${cell}`],
    ['& Body >', `.t ${body} > ${cell}`],
    ['& @.x', `.t ${cell}.x`],
  ])('starts at the root in %j', ($, selector) => {
    expect(select($)).toEqual({ selectors: [selector], warnings: [] });
  });

  it('reads each item of a list by itself', () => {
    expect(select('&::before, > Body >, h1 .x, a[title="A, B"]')).toEqual({
      selectors: [
        '.t::before',
        `.t > ${body} > ${cell}`,
        '.t h1 .x',
        '.t a[title="A, B"]',
      ],
      warnings: [],
    });
  });

  it('starts inside of the sub-element that has it', () => {
    const rules = renderStyles(
      {
        Body: {
          $: '>',
          Before: { $: '&::before', order: 1 },
          Cell: { $: '& .x >', order: 2 },
        },
      },
      '.t',
    );
    expect(rules.map((rule) => rule.selector)).toEqual([
      `.t > ${body}::before`,
      `.t > ${body} .x > ${cell}`,
    ]);
  });

  it.each([null, undefined])('is the default for %s', ($) => {
    const styles = { Cell: { $, order: 1 } } as unknown as Styles;
    expect(renderStyles(styles, '.t')[0].selector).toBe(`.t ${cell}`);
  });

  it.each([
    ['&', 'Write the styles of "Cell" in the root'],
    ['.dark &', "fill: { '@parent(.dark)': … }"],
    ['& + &', 'has "&" after its start'],
    ['&&', 'has "&" after its start'],
    ['a:not(&)', 'has "&" after its start'],
    ['+', 'outside the root scope'],
    ['~ Row', 'outside the root scope'],
    ['>>', 'consecutive combinators'],
    ['a > + b', 'consecutive combinators'],
    ['#id', 'unrecognized token "#id"'],
    ['h1 123', 'unrecognized token "123"'],
    // Two elements with nothing between them.
    ['&h1', 'needs a space or a combinator before "h1"'],
    ['&Body >', 'needs a space or a combinator before "Body"'],
    ['h1*', 'needs a space or a combinator before "*"'],
    ['Body@', 'needs a space or a combinator before "@"'],
  ])('refuses %j', ($, problem) => {
    const { selectors, warnings } = select($);
    expect(selectors).toEqual([]);
    expect(warnings).toEqual([expect.stringContaining(problem)]);
    expect(warnings[0]).toContain(`Selector affix "${$}"`);
  });

  it.each([
    [
      '::before',
      `Write "&::before" for the element itself, "@::before" for this sub-element, or "*::before" for every descendant.`,
    ],
    [
      '::part(label)',
      `Write "&::part(label)" for the element itself, "@::part(label)" for this sub-element, or "*::part(label)" for every descendant.`,
    ],
    [
      ':before',
      `Write "&:before" for the element itself, "@:before" for this sub-element, or "*:before" for every descendant.`,
    ],
    [
      ':hover',
      `Write the state in a value, such as fill: { '@own(:hover)': … }, or "*:hover" for every descendant.`,
    ],
    [
      ':not(.x) > a',
      `Write the state in a value, such as fill: { '@own(:hover)': … }, or "*:not(.x) > a" for every descendant.`,
    ],
  ])('refuses %j, which has no element', ($, fix) => {
    expect(select($)).toEqual({
      selectors: [],
      warnings: [`Selector affix "${$}" has no element before it. ${fix}`],
    });
  });

  it('gives no CSS for a list with an item that it refuses', () => {
    expect(select('>, ::before').selectors).toEqual([]);
  });
});

import { configure, resetConfig } from '../config';
import type { Styles } from '../styles/types';

import { clearPipelineCache, renderStyles } from './index';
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
    ['#main >', `.t #main > ${cell}`],
    // Any depth of parentheses, and any text in quotes.
    ['a:not(:is(.x, :has(> img)))', '.t a:not(:is(.x, :has(> img)))'],
    ['li:not(:has(> :not(@)))', `.t li:not(:has(> :not(${cell})))`],
    ['[title="a]b"]', '.t [title="a]b"]'],
    ['a:not([href*="A@"], @)', `.t a:not([href*="A@"], ${cell})`],
    ['a[href*="@"] > Row', `.t a[href*="@"] > ${row} ${cell}`],
    ['a:not([href*="@"]) > Row', `.t a:not([href*="@"]) > ${row} ${cell}`],
    ['a:not([href*="]@"]) > Row', `.t a:not([href*="]@"]) > ${row} ${cell}`],
    ['.a\\@b > Row', `.t .a\\@b > ${row} ${cell}`],
    ['a:has(> @) > Row', `.t a:has(> ${cell}) > ${row}`],
    ['a:not([href*="&"])', '.t a:not([href*="&"])'],
    ['a[href*="&"] > .a\\&b', '.t a[href*="&"] > .a\\&b'],
    // Any name that CSS takes for a class.
    ['.sm\\:flex .is_open', '.t .sm\\:flex .is_open'],
    ['.é', '.t .é'],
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
    ['.5', 'unrecognized token "."'],
    ['.-5', 'unrecognized token "."'],
    ['a:not(.x', 'unrecognized token "(.x"'],
    ['h1 123', 'unrecognized token "123"'],
    ['a[[b]', 'unrecognized token "["'],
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

describe('a style key that is a selector', () => {
  /** The rules of these styles, and the warnings. */
  function render(styles: Record<string, unknown>) {
    const warnings: string[] = [];
    clearPipelineCache();
    const restore = setWarningHandler(({ code, message }) => {
      expect(code).toBe('SELECTOR_KEY');
      warnings.push(message);
    });
    const rules = renderStyles(styles as Styles, '.t').map(
      (rule) => `${rule.selector} { ${rule.declarations} }`,
    );
    restore();
    return { rules, warnings };
  }

  it.each([
    // A pseudo-element
    ['&::before', '.t::before', `a sub-element: Before: { $: '&::before', … }`],
    ['&:after', '.t:after', `a sub-element: After: { $: '&:after', … }`],
    [
      '&::placeholder',
      '.t::placeholder',
      `a sub-element: Placeholder: { $: '&::placeholder', … }`,
    ],
    [
      '&::-webkit-scrollbar-thumb',
      '.t::-webkit-scrollbar-thumb',
      `a sub-element: WebkitScrollbarThumb: { $: '&::-webkit-scrollbar-thumb', … }`,
    ],
    [
      '&::part(label)',
      '.t::part(label)',
      `a sub-element: PartLabel: { $: '&::part(label)', … }`,
    ],
    // A state
    ['&:hover', '.t:hover', `the state in a value: fill: { ':hover': … }`],
    ['&.active', '.t.active', `the state in a value: fill: { '.active': … }`],
    [
      '&[data-x="a b"]',
      '.t[data-x="a b"]',
      `the state in a value: fill: { '[data-x="a b"]': … }`,
    ],
    [
      '&:not(:has(> a)):hover.x',
      '.t:not(:has(> a)):hover.x',
      `the state in a value: fill: { ':not(:has(> a)) & :hover & .x': … }`,
    ],
    [
      '&:not(:is(.x, :has(> a))).sm\\:flex[title="a]b"]',
      '.t:not(:is(.x, :has(> a))).sm\\:flex[title="a]b"]',
      `the state in a value: fill: { ':not(:is(.x, :has(> a))) & .sm\\:flex & [title="a]b"]': … }`,
    ],
    [
      '.dark &',
      '.t .dark &',
      `the state in a value: fill: { '@parent(.dark)': … }`,
    ],
    ['&', '.t', 'the styles without it'],
    [
      '& + &',
      '.t + &',
      `a state that tells the elements apart: fill: { ':not(:first-child)': … }`,
    ],
    [
      '.dark &:hover',
      '.t .dark &:hover',
      `the state in a value: fill: { '@parent(.dark) & :hover': … }`,
    ],
    [
      '.dark & > a',
      '.t .dark & > a',
      `a sub-element: Name: { $: '& > a', fill: { '@parent(.dark)': … }, … }`,
    ],
    [
      '.dark &::before',
      '.t .dark &::before',
      `a sub-element: Before: { $: '&::before', fill: { '@parent(.dark)': … }, … }`,
    ],
    // Another element
    ['& > a', '.t > a', `a sub-element: Name: { $: '& > a', … }`],
    ['.x', '.t .x', `a sub-element: Name: { $: '.x', … }`],
    [
      '&:hover .x',
      '.t:hover .x',
      `a sub-element: Name: { $: '&:hover .x', … }`,
    ],
  ])('keeps the CSS of "%s", and warns', (key, selector, fix) => {
    expect(render({ [key]: { order: 1 } })).toEqual({
      rules: [`${selector} { order: 1; }`],
      warnings: [`Style key "${key}" is a selector. Write ${fix}.`],
    });
  });

  it('warns about a list of states', () => {
    expect(render({ '&:hover, &.x:focus': { order: 1 } })).toEqual({
      rules: ['.t:hover { order: 1; }', '.t.x:focus { order: 1; }'],
      warnings: [
        `Style key "&:hover, &.x:focus" is a selector. Write the state in a value: fill: { ':hover | .x & :focus': … }.`,
      ],
    });
  });

  it('warns about a list with another element', () => {
    expect(render({ '&:hover, & > a': { order: 1 } })).toEqual({
      rules: ['.t:hover { order: 1; }', '.t > a { order: 1; }'],
      warnings: [
        `Style key "&:hover, & > a" is a selector. Write a sub-element: Name: { $: '&:hover, & > a', … }.`,
      ],
    });
  });

  it('warns in a sub-element, where a state needs `@own()`', () => {
    expect(
      render({ Title: { '&:hover': { order: 1 }, '&::after': { order: 2 } } }),
    ).toEqual({
      rules: [
        '.t [data-element="Title"]:hover { order: 1; }',
        '.t [data-element="Title"]::after { order: 2; }',
      ],
      warnings: [
        `Style key "&:hover" is a selector. Write the state in a value: fill: { '@own(:hover)': … }.`,
        `Style key "&::after" is a selector. Write a sub-element: After: { $: '&::after', … }.`,
      ],
    });
  });

  it('names a pseudo-element after its whole selector', () => {
    const names = (key: string) =>
      render({ [key]: { order: 1 } }).warnings[0].match(/\w+(?=: \{ \$)/)![0];

    // Two selectors for one pseudo-element need two names.
    expect(names('&:hover::before')).toBe('HoverBefore');
    expect(names('& a.x::after')).toBe('AXAfter');
    expect(names('&::before, &::after')).toBe('BeforeAfter');
    expect(names('.dark &:hover::before')).toBe('HoverBefore');
    expect(names('a::before')).toBe('ABefore');
  });

  it.each([
    [':hover', `the state in a value: fill: { ':hover': … }`],
    ['[open]', `the state in a value: fill: { '[open]': … }`],
    [':hover, [open]', `the state in a value: fill: { ':hover | [open]': … }`],
    ['::before', `a sub-element: Before: { $: '&::before', … }`],
    [':hover > a', `a sub-element: Name: { $: '&:hover > a', … }`],
    ['> a', `a sub-element: Name: { $: '> a', … }`],
    ['+ a', `a sub-element: Name: { $: '& + a', … }`],
    ['~ a, > b', `a sub-element: Name: { $: '& ~ a, > b', … }`],
    ['*', `a sub-element: Name: { $: '*', … }`],
    ['h1, h2', `a sub-element: Name: { $: 'h1, h2', … }`],
    ['h1 a', `a sub-element: Name: { $: 'h1 a', … }`],
    ['a:hover', `a sub-element: Name: { $: 'a:hover', … }`],
    ['a[href="#x"]', `a sub-element: Name: { $: 'a[href="#x"]', … }`],
  ])('ignores "%s", and warns', (key, fix) => {
    expect(render({ order: 1, [key]: { order: 2 } })).toEqual({
      rules: ['.t { order: 1; }'],
      warnings: [
        `Style key "${key}" is a selector, so Tasty ignores it. Write ${fix}.`,
      ],
    });
  });

  it.each([
    'theme=danger',
    '!disabled',
    'hovered & pressed',
    'a | b',
    'a ^ b',
    '_',
    '__',
  ])('ignores the state "%s", and warns', (key) => {
    expect(render({ order: 1, [key]: { order: 2 } })).toEqual({
      rules: ['.t { order: 1; }'],
      warnings: [
        `Style key "${key}" is a state, so Tasty ignores it. Write the state in a value: fill: { '${key}': … }.`,
      ],
    });
  });

  it.each(['h1', 'a', 'svg', 'g', 'button'])(
    'warns about "%s", the name of an element',
    (key) => {
      const warning = `Style key "${key}" is the name of an element, and Tasty reads it as a CSS property. Write a sub-element: Name: { $: '${key}', … }.`;
      expect(render({ [key]: { color: 'red' } }).warnings).toEqual([warning]);
      expect(render({ Title: { [key]: { color: 'red' } } }).warnings).toEqual([
        warning,
      ]);
    },
  );

  it('says nothing about a style of the project with such a name', () => {
    configure({
      handlers: { label: ({ label }) => ({ order: String(label) }) },
    });
    expect(render({ label: { _: 1 } })).toEqual({
      rules: ['.t { order: 1; }'],
      warnings: [],
    });
    resetConfig();
  });

  it.each([
    ['@mobile', ` Write a state in a value: fill: { '@mobile': … }.`],
    [
      '@media(w < 600px)',
      ` Write a state in a value: fill: { '@media(w < 600px)': … }.`,
    ],
    ['@(w < 9px)', ` Write a state in a value: fill: { '@(w < 9px)': … }.`],
    ['@starting', ` Write a state in a value: fill: { '@starting': … }.`],
    // The key is no state as it is.
    [
      '@media (max-width: 600px)',
      ` Write a state in a value: fill: { '@media(w < 600px)': … }.`,
    ],
    [
      '@container (w < 9px)',
      ` Write a state in a value: fill: { '@media(w < 600px)': … }.`,
    ],
    ['@layer', ` Write a state in a value: fill: { '@media(w < 600px)': … }.`],
    ['@keyframes spin', ` Write '@keyframes': { name: … }.`],
    ['@fontFace', ` Write '@font-face': { name: … }.`],
    ['@properties', ` Write '@property': { name: … }.`],
  ])('ignores "%s" with styles, and warns', (key, fix) => {
    const warning = `Style key "${key}" can't have styles, so Tasty ignores it.${fix}`;
    expect(render({ order: 1, [key]: { order: 2 } })).toEqual({
      rules: ['.t { order: 1; }'],
      warnings: [warning],
    });
    expect(render({ Title: { [key]: { order: 2 } } })).toEqual({
      rules: [],
      warnings: [warning],
    });
  });

  it('says nothing about the other keys', () => {
    expect(
      render({
        '@mobile': '@media(w < 600px)',
        '@keyframes': { spin: { to: { rotate: '1turn' } } },
        '@property': { $x: { syntax: '<number>' } },
        '> a': null,
        $größe: '1x',
        '#own-1': 'red',
        '--raw': 1,
        '-webkit-line-clamp': 2,
        // Properties of CSS that are elements too.
        ...Object.fromEntries(
          ['content', 'cursor', 'filter', 'font', 'marker', 'mask', 'r'].map(
            (name) => [name, { _: 'none' }],
          ),
        ),
        h1: 'red',
      }).warnings,
    ).toEqual([]);
  });

  // The advice has to give the same CSS.
  it.each([
    '&::before',
    '&:hover, & > a',
    '.x',
    '& h1 .x',
    '&:not(:has(a)) b',
    '& a:not(:is(.x, :has(> img)))',
    '& .sm\\:flex',
    '& #main',
  ])('gives the same CSS for "%s" in a `$`', (key) => {
    expect(render({ Name: { $: key, order: 1 } })).toEqual({
      rules: render({ [key]: { order: 1 } }).rules,
      warnings: [],
    });
  });

  it.each(['.sm\\:flex', '.is_open', '.é', ':not(:is(.x, :has(> a)))'])(
    'gives a rule for "%s" as a state',
    (state) => {
      expect(render({ order: { [state]: 1 } })).toEqual({
        rules: [`.t:where(${state}) { order: 1; }`],
        warnings: [],
      });
    },
  );
});

describe('a key with a capital letter', () => {
  function warningsOf(styles: Record<string, unknown>): string[] {
    const warnings: string[] = [];
    clearPipelineCache();
    const restore = setWarningHandler(({ message }) => {
      warnings.push(message);
    });
    renderStyles(styles as Styles, '.t');
    restore();
    return warnings;
  }

  it.each(['red', 5, true])('needs styles, not %j', (value) => {
    expect(warningsOf({ Title: value })).toEqual([
      `Style key "Title" starts with a capital letter, so it is a sub-element. It needs an object with styles, so Tasty ignores "${value}".`,
    ]);
    expect(warningsOf({ '&:hover': value })).toEqual([
      `Style key "&:hover" is a selector. It needs an object with styles, so Tasty ignores "${value}".`,
    ]);
  });

  it.each([
    ['WebkitTextSizeAdjust', '-webkit-text-size-adjust'],
    ['MozOsxFontSmoothing', '-moz-osx-font-smoothing'],
  ])('is no property of CSS: %s', (key, property) => {
    const warning = `Style key "${key}" starts with a capital letter, so it is a sub-element. For the CSS property, write "${property}".`;
    expect(warningsOf({ [key]: 'none' })).toEqual([warning]);
    expect(warningsOf({ [key]: { _: 'none' } })[0]).toBe(warning);
    expect(warningsOf({ [property]: { _: 'none' } })).toEqual([]);
  });

  it.each([null, undefined, false, 0, '', {}, { order: 1 }])(
    'can have the value %j',
    (value) => {
      expect(warningsOf({ Title: value, '&:hover': null })).toEqual([]);
      expect(warningsOf({ WebkitScrollbar: value })).toEqual([]);
    },
  );
});

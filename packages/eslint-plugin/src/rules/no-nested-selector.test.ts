import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './no-nested-selector.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

const wrap = (styles: string) => `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${styles} } });
      `;

/** The text for a key: what it is, and what to write. */
const reported = (key: string, advice: string) => ({
  message: `Style key "${key}" is a selector. Write ${advice}.`,
});

tester.run('no-nested-selector', rule, {
  valid: [
    wrap(`Image: { width: '100%' }`),
    wrap(`Before: { $: '&::before', content: '""' }`),
    wrap(`fill: { _: '#white', ':hover': '#blue', '.active': '#red' }`),
    // `valid-styles-structure` reports a state
    wrap(`'[open]': { fill: '#blue' }`),
    // The only way to remove the styles of such a key
    wrap(`'&::before': null, '&::after': false, '&:hover': undefined`),
  ],
  invalid: [
    {
      code: wrap(`'& img': { width: '100%' }`),
      errors: [reported('& img', `a sub-element: Name: { $: '& img', … }`)],
    },
    {
      code: wrap(`'.icon .label': { width: '100%' }`),
      errors: [
        reported(
          '.icon .label',
          `a sub-element: Name: { $: '.icon .label', … }`,
        ),
      ],
    },
    {
      code: wrap(`'[open] > a': { width: '100%' }`),
      errors: [
        {
          message: `Style key "[open] > a" is a selector, so Tasty ignores it. Write a sub-element: Name: { $: '&[open] > a', … }.`,
        },
      ],
    },
    {
      code: wrap(`'&:hover': { fill: '#blue' }`),
      errors: [
        reported('&:hover', `the state in a value: fill: { ':hover': … }`),
      ],
    },
    {
      code: wrap(`Title: { '&.active': { fill: '#blue' } }`),
      errors: [
        reported(
          '&.active',
          `the state in a value: fill: { '@own(.active)': … }`,
        ),
      ],
    },
    // Tasty ignores the other selectors
    ...[
      ['> a', '> a'],
      ['+ a', '& + a'],
      ['h1, h2', 'h1, h2'],
      ['#id > a', '#id > a'],
      ['a:hover', 'a:hover'],
    ].map(([key, affix]) => ({
      code: wrap(`'${key}': { width: '100%' }`),
      errors: [
        {
          message: `Style key "${key}" is a selector, so Tasty ignores it. Write a sub-element: Name: { $: '${affix}', … }.`,
        },
      ],
    })),
    {
      code: wrap(`':hover': { fill: '#blue' }, '::before': { content: '""' }`),
      errors: [
        {
          message: `Style key ":hover" is a selector, so Tasty ignores it. Write the state in a value: fill: { ':hover': … }.`,
        },
        {
          message: `Style key "::before" is a selector, so Tasty ignores it. Write a sub-element: Before: { $: '&::before', … }.`,
        },
      ],
    },

    // A pseudo-element becomes a sub-element
    {
      code: wrap(`'&::before': { content: '""' }`),
      output: wrap(`Before: { $: '&::before', content: '""' }`),
      errors: [
        reported('&::before', `a sub-element: Before: { $: '&::before', … }`),
      ],
    },
    {
      code: wrap(`
          Title: {
            "&:hover::-webkit-scrollbar": {
              fill: { _: '#clear', ':hover': '#gray' },
              width: '1x',
            },
          },
        `),
      output: wrap(`
          Title: {
            HoverWebkitScrollbar: {
              $: "&:hover::-webkit-scrollbar",
              fill: { _: '#clear', ':hover': '#gray' },
              width: '1x',
            },
          },
        `),
      errors: [{ messageId: 'noNestedSelector' }],
    },
    {
      code: wrap(`'&::after': {}`),
      output: wrap(`After: { $: '&::after' }`),
      errors: [{ messageId: 'noNestedSelector' }],
    },
    // Two selectors for one pseudo-element
    {
      code: wrap(
        `'&::before': { opacity: 0 }, '&:hover::before': { opacity: 1 }`,
      ),
      output: wrap(
        `Before: { $: '&::before', opacity: 0 }, HoverBefore: { $: '&:hover::before', opacity: 1 }`,
      ),
      errors: [
        { messageId: 'noNestedSelector' },
        { messageId: 'noNestedSelector' },
      ],
    },
    // Two keys for one name
    {
      code: wrap(`'&:before': { opacity: 0 }, '&::before': { opacity: 1 }`),
      output: null,
      errors: [
        { messageId: 'noNestedSelector' },
        { messageId: 'noNestedSelector' },
      ],
    },
    // The name can be taken, or the styles are not visible
    ...[
      `'&::before': STYLES`,
      `'&::before': { content: '""' }, Before: { $: '&::before' }`,
      `...BASE, '&::before': { content: '""' }`,
      `[NAME]: {}, '&::before': { content: '""' }`,
      `'&::before': { ...BASE }`,
      `'&::before, &::after': { content: '""' }`,
    ].map((styles) => ({
      code: wrap(styles),
      output: null,
      errors: [{ messageId: 'noNestedSelector' as const }],
    })),
  ],
});

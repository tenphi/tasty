import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './valid-state-definition.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

tester.run('valid-state-definition', rule, {
  valid: [
    // Valid media query definition
    {
      code: `
        import { configure } from '@tastyle/react';
        configure({
          states: {
            '@mobile': '@media(w < 768px)',
            '@tablet': '@media(768px <= w < 1024px)',
          },
        });
      `,
    },
    // Valid root state definition
    {
      code: `
        import { configure } from '@tastyle/react';
        configure({
          states: {
            '@dark': '@root(theme=dark)',
          },
        });
      `,
    },
    // Aliases of a component, and keys that are not aliases
    `import { tasty } from '@tastyle/react';
      tasty({ styles: {
        '@open': '[open] | :popover-open',
        '@near': '@open & @root(@dark)',
        '@keyframes': { fade: { from: { opacity: 0 } } },
        $gap: '1x',
      } });`,
    // Non-configure calls are ignored
    {
      code: `
        const configure = () => {};
        configure({
          states: {
            'invalid': 'whatever',
          },
        });
      `,
    },
    // Non-tasty imports are ignored
    {
      code: `
        import { configure } from 'other-lib';
        configure({
          states: {
            'invalid': 'whatever',
          },
        });
      `,
    },
  ],
  invalid: [
    // A pair that names each other. The third alias only uses it.
    ...['configure({ states: ', 'tasty({ styles: '].map((call) => ({
      code: `
        import { configure, tasty } from '@tastyle/react';
        ${call}{ '@a': '@b & open', '@b': 'large | @a', '@c': '@a' } });
      `,
      errors: ['@a', '@b'].map((alias) => ({
        message: new RegExp(`"${alias}" is circular`),
      })),
    })),
    // Aliases of a component
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          '@layer': '@media(w < 768px)',
          '@2xl': '@media(w > 1536px)',
          '@open': '[open] :hover',
          '@dark': '@root(dark) | @media(dark)',
          Title: { '@near': '@root(:hovr)' },
        } });
      `,
      errors: [
        {
          message:
            '"@layer" can\'t be the name of a state alias, because it is a name of CSS or Tasty. Tasty ignores the alias. Choose another name.',
        },
        {
          message:
            '"@2xl" can\'t be the name of a state alias. Write "@" and then letters, digits and hyphens.',
        },
        {
          message:
            'State key "@open" is not valid: "@open" is "[open] :hover": there is no operator before ":hover". Tasty ignores this key.',
        },
        {
          message:
            "Unknown feature 'dark' in '@media(dark)'. Write 'prefers-color-scheme: dark'.",
        },
        { message: "Unknown pseudo-class ':hovr'." },
      ],
    },
    // State alias without @ prefix
    {
      code: `
        import { configure } from '@tastyle/react';
        configure({
          states: {
            'mobile': '@media(w < 768px)',
          },
        });
      `,
      errors: [
        {
          message:
            '"mobile" can\'t be the name of a state alias. Write "@" and then letters, digits and hyphens.',
        },
      ],
    },
    // Empty media query
    {
      code: `
        import { configure } from '@tastyle/react';
        configure({
          states: {
            '@empty': '@media()',
          },
        });
      `,
      errors: [
        {
          message:
            'State key "@empty" is not valid: "@media()" is empty. Tasty ignores this key.',
        },
      ],
    },
  ],
});

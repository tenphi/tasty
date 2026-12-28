import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './no-unknown-state-alias.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

const unknown = (alias: string) => ({
  message: new RegExp(`: "${alias}" is not defined`),
});

tester.run('no-unknown-state-alias', rule, {
  valid: [
    // An alias can have a value that the code makes when it runs.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          '@narrow': '@tiny',
          '@tiny': \`@media(w < \${width})\`,
          fill: { _: '#white', '@narrow': '#blue', '@tiny': '#red' },
        }});
      `,
    },
    // No states configured and no local aliases — rule is inactive
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '@anything': '#blue',
          },
        }});
      `,
    },
    // Local state alias defined and referenced — should be recognized
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          '@active': '@root(active)',
          fill: {
            _: '#white',
            '@active': '#blue',
          },
        }});
      `,
    },
    // A name that no alias can have is reported by valid-state-key
    `import { tasty } from '@tastyle/react';
      tasty({ styles: { '@active': '@root(active)', fill: { '@layer': '#blue' } } });`,
    // Local state alias used in sub-element
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          '@active': '@root(active)',
          Title: {
            fill: {
              _: '#white',
              '@active': '#blue',
            },
          },
        }});
      `,
    },
    // Built-in state prefixes with local aliases present
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          '@active': '@root(active)',
          fill: {
            _: '#white',
            '@media(w < 768px)': '#small',
            '@root(theme=dark)': '#dark',
            '@active': '#blue',
          },
        }});
      `,
    },
    // Multiple local state aliases
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          '@dark': '@root(schema=dark)',
          '@mobile': '@media(w < 768px)',
          fill: {
            _: '#white',
            '@dark': '#dark-bg',
            '@mobile': '#small-bg',
          },
        }});
      `,
    },
    // Known alias at the start of a compound key
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          '@selected': ':checked',
          fill: {
            _: '#white',
            '@selected | indeterminate': '#blue',
            '@selected & @media(w < 768px)': '#purple',
            '@selected & !disabled': '#green',
          },
        }});
      `,
    },
    // Known alias inside groups, after operators, and in computed keys
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          '@selected': ':checked',
          fill: {
            _: '#white',
            '(@selected | indeterminate)': '#blue',
            'hovered & @selected': '#purple',
            '!@selected': '#gray',
            ['@selected, indeterminate']: '#green',
          },
        }});
      `,
    },
    // Built-in prefixes mixed with aliases in compound keys
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          '@selected': ':checked',
          fill: {
            _: '#white',
            '@root(theme=dark) & @selected': '#dark',
            '@starting | @selected': '#clear',
            '@(w < 600px) & @selected': '#small',
            '@supports(display: grid) | @root(@selected)': '#grid',
          },
        }});
      `,
    },
  ],
  invalid: [
    // Local alias defined but unknown alias used
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          '@active': '@root(active)',
          fill: {
            _: '#white',
            '@unknown': '#blue',
          },
        }});
      `,
      errors: [
        {
          message:
            'State key "@unknown" is not valid: "@unknown" is not defined in configure({ states }) or in these styles. Tasty ignores this key. Lint knows @active. If your app defines another one, add it to \'states\' in your tasty config.',
        },
      ],
    },
    // In the value of another alias
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { '@active': '@root(@dark)', fill: { '@active': '#blue' } } });
      `,
      errors: [{ messageId: 'unknownAlias' }],
    },
    // Unknown alias in compound keys is reported by its own name
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          '@selected': ':checked',
          fill: {
            _: '#white',
            '@unknown | indeterminate': '#blue',
            'hovered & @missing': '#purple',
            '(@absent | indeterminate)': '#green',
            '@root(@nested)': '#gray',
          },
        }});
      `,
      errors: [
        unknown('@unknown'),
        unknown('@missing'),
        unknown('@absent'),
        unknown('@nested'),
      ],
    },
    // Each distinct unknown alias in a key is reported once
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          '@selected': ':checked',
          fill: {
            _: '#white',
            '@selected & @unknown | @unknown & @other': '#blue',
          },
        }});
      `,
      errors: [unknown('@unknown'), unknown('@other')],
    },
  ],
});

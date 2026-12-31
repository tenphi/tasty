import { RuleTester } from '@typescript-eslint/rule-tester';
import { resolve } from 'node:path';
import rule from './no-unknown-state-alias.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

// Its config has the state `@dark`.
const filename = resolve('test/fixtures/style-values/component.tsx');

const unknown = (alias: string) => ({
  message: new RegExp(`: "${alias}" is not defined`),
});

const inFile = (code: string) => ({
  filename,
  code: `
    import { tasty, tastyStatic, mergeStyles } from '@tastyle/react';
    ${code}
  `,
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
    // Without states in the config, the app can define any. A local one doesn't
    // change that.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          '@open': 'size=large',
          fill: { _: '#white', '@anything': '#blue', '@open': '#red' },
        }});
      `,
    },
    // A variant sees the aliases of `styles`.
    inFile(`tasty({
      styles: { '@open': 'size=large' },
      variants: { danger: { fill: { '@open': '#b' }, Icon: { fill: { '@open': '#b' } } } },
    });`),
    inFile(`tasty({
      styles: mergeStyles({ '@open': 'size=large' }, {}),
      variants: { danger: { fill: { '@open': '#b' } } },
    });`),
    // Other styles can define any.
    inFile(`tasty(Base, { styles: { fill: { '@any': '#b' } } });`),
    inFile(
      `tasty(Base, { variants: { danger: { fill: { '@any': '#b' } } } });`,
    ),
    inFile(
      `tasty(Base, { styles: mergeStyles({ fill: { '@any': '#b' } }, {}) });`,
    ),
    inFile(`tastyStatic(base, { fill: { '@any': '#b' } });`),
    inFile(`const a = <Base styles={{ fill: { '@any': '#b' } }} />;`),
    inFile(
      `function A() { const own = { fill: { '@any': '#b' } }; return <Base styles={own} />; }`,
    ),
    inFile(`tasty({ styles: { ...base, fill: { '@any': '#b' } } });`),
    inFile(`mergeStyles(base, { fill: { '@any': '#b' } });`),
    // `valid-state-key` reports what else is wrong with a key.
    inFile(`tasty({ styles: { fill: { '@any && hovered': '#b' } } });`),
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
      filename,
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
            'State key "@unknown" is not valid: "@unknown" is not defined in configure({ states }) or in these styles. Tasty ignores this key. Lint knows @dark, @active. If your app defines another one, add it to \'states\' in your tasty config.',
        },
      ],
    },
    // In a variant, and in styles that get a selector
    ...[
      `tasty({ styles: { gap: '1x' }, variants: { danger: { fill: { '@any': '#b' } } } });`,
      `tastyStatic('.card', { fill: { '@any': '#b' } });`,
      `const cardStyles = { fill: { '@any': '#b' } };`,
    ].map((code) => ({ ...inFile(code), errors: [unknown('@any')] })),
    // In the value of another alias
    {
      filename,
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { '@active': '@root(@drak)', fill: { '@active': '#blue' } } });
      `,
      errors: [{ messageId: 'unknownAlias' }],
    },
    // Unknown alias in compound keys is reported by its own name
    {
      filename,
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
      filename,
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

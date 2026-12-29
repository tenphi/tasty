import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './valid-state-key.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

tester.run('valid-state-key', rule, {
  valid: [
    `import { tasty } from '@tastyle/react';
      tasty({ styles: { order: {
        _: 0,
        '@parent(X & hovered, >)': 1,
        '@parent([aria-label="Control, Group"], >) & :has(> Control-Group[title=") ] Group"])': 2,
      } } });`,
    // Default (empty) state
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            'hovered': '#blue',
          },
        }});
      `,
    },
    // Pseudo-classes
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            ':hover': '#blue',
            ':focus-visible': '#red',
          },
        }});
      `,
    },
    // Combined states with AND
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            'hovered & !disabled': '#blue',
          },
        }});
      `,
    },
    // Value modifier
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            'theme=dark': '#dark',
          },
        }});
      `,
    },
    // @media dimension query
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          padding: {
            _: '2x',
            '@media(w < 768px)': '1x',
          },
        }});
      `,
    },
    // @media range query
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '@media(600px <= w < 1200px)': '#blue',
          },
        }});
      `,
    },
    // @root state
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '@root(theme=dark)': '#dark',
          },
        }});
      `,
    },
    // @starting
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '@starting': '#transparent',
          },
        }});
      `,
    },
    // @supports
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '@supports(display: grid)': '#blue',
          },
        }});
      `,
    },
    // OR operator
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            'hovered | focused': '#blue',
          },
        }});
      `,
    },
    // Value modifier with operators
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            'size=large': '#blue',
            'size^=sm': '#green',
          },
        }});
      `,
    },
    // Class selector
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '.active': '#blue',
          },
        }});
      `,
    },
    // Attribute selector
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '[aria-expanded="true"]': '#blue',
          },
        }});
      `,
    },
    // Container query
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          width: {
            _: '100%',
            '@(w < 600px)': '50%',
          },
        }});
      `,
    },
    // @parent state
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '@parent(hovered)': '#blue',
          },
        }});
      `,
    },
    // @parent with direct parent syntax
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '@parent(theme=dark, >)': '#dark',
          },
        }});
      `,
    },
    // Non-tasty code should be ignored
    {
      code: `
        const obj = { fill: { '???': 'red' } };
      `,
    },
    // Local state alias defined and referenced in the same styles object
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
    // Local state alias used in combined expression
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          '@active': '@root(active)',
          fill: {
            _: '#white',
            '@active & hovered': '#blue',
          },
        }});
      `,
    },
    // Local state alias referenced inside a sub-element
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
          },
          padding: {
            _: '2x',
            '@mobile': '1x',
          },
        }});
      `,
    },
    // @own and @parent with nested pseudo-classes containing parentheses
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          Item: {
            border: {
              _: '1bw solid #border',
              '@own(:last-child) & @parent(:is(details), >)': 'none',
            },
          },
        }});
      `,
    },
    // @parent with :has() containing nested selectors
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '@parent(:has(> Icon))': '#blue',
          },
        }});
      `,
    },
    // @root with :is() containing nested selectors
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '@root(:is(body.dark))': '#dark',
          },
        }});
      `,
    },
    // @own with pseudo-class function
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          Item: {
            fill: {
              _: '#white',
              '@own(:nth-child(2n+1))': '#gray',
            },
          },
        }});
      `,
    },
    // Standard pseudo-classes, functional ones included (issue #77)
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          transform: { _: 'none', ':dir(rtl)': 'rotate(180deg)' },
          opacity: { _: '0', ':popover-open': '1' },
          Panel: { opacity: { _: '0', '@own(:popover-open)': '1' } },
          fill: {
            _: '#white',
            ':lang(ar) & :open': '#blue',
            ':modal | :fullscreen': '#black',
            ':state(checked) & :defined': '#green',
            ':user-invalid & !:user-valid': '#red',
            ':host(.compact) & :has-slotted': '#gray',
          },
        }});
      `,
    },
    // Standalone '__' fallback floor
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          inset: {
            '__': 'auto',
            '@(scroll-state(stuck: top))': '0 auto auto auto',
          },
        }});
      `,
    },
    // '__' fallback floor alongside the '_' default and other states
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            '__': '#white',
            _: '#gray',
            'hovered': '#blue',
          },
        }});
      `,
    },
  ],
  invalid: [
    // The default state of Tasty 3, reported without a fix
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '': '#gray',
            hovered: '#blue',
          },
          Label: { color: { ['']: '#text' } },
        }});
      `,
      output: null,
      errors: [
        { messageId: 'oldDefaultState', line: 6 },
        { messageId: 'oldDefaultState', line: 9 },
      ],
    },
    // '__' fallback floor combined with state logic
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '__ & hovered': '#blue',
          },
        }});
      `,
      errors: [{ messageId: 'invalidStateKey' }],
    },
    // '_' default state combined with state logic
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '_ & hovered': '#blue',
          },
        }});
      `,
      errors: [{ messageId: 'invalidStateKey' }],
    },
    // Unrecognized characters
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '???': '#blue',
          },
        }});
      `,
      errors: [{ messageId: 'invalidStateKey' }],
    },
    // Invalid token (starts with number)
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '123invalid': '#blue',
          },
        }});
      `,
      errors: [{ messageId: 'invalidStateKey' }],
    },
    // Misspelled pseudo-classes, simple and functional
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            ':popover-opened': '#blue',
            ':direction(rtl)': '#red',
          },
        }});
      `,
      errors: [
        {
          messageId: 'invalidStateKey',
          data: { reason: "Unknown pseudo-class ':popover-opened'." },
        },
        {
          messageId: 'invalidStateKey',
          data: { reason: "Unknown pseudo-class ':direction'." },
        },
      ],
    },
    // A media feature that CSS doesn't have
    {
      code: `
        import { Box, tasty } from '@tastyle/react';
        tasty({ styles: { fill: { _: '#white', '@media(landscape)': '#blue' } } });
        <Box fill={{ _: '#white', '@media(is < 600px)': '#blue' }} />;
      `,
      languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
      errors: [
        {
          message:
            "Unknown feature 'landscape' in '@media(landscape)'. Write 'orientation: landscape'.",
        },
        {
          message:
            'State key "@media(is < 600px)" is not valid: "is" is the size of a container: @(is < 40x). For the screen, write "w". Tasty ignores this key.',
        },
      ],
    },
    // Note: @own() at root is now handled by the 'no-own-at-root' rule
  ],
});

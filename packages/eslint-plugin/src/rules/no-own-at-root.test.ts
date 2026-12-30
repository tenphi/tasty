import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './no-own-at-root.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

tester.run('no-own-at-root', rule, {
  valid: [
    // @own() inside sub-element is fine
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          Icon: {
            fill: {
              _: '#white',
              '@own(:hover)': '#blue',
            },
          },
        }});
      `,
    },
    // Plain pseudo-class at root is fine
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            ':hover': '#blue',
          },
        }});
      `,
    },
    // Shared styles may be spread into a sub-element, where @own() matters.
    {
      code: `
        import { tasty, type Styles } from '@tastyle/react';
        const CELL_STYLES: Styles = {
          textAlign: { _: 'start', '@own(align=center)': 'center' },
          position: { _: 'static', '@own(pin=start | pin=end)': 'sticky' },
          Icon: { fill: { _: '#white', '@own(:hover)': '#blue' } },
        };
        const VARIANTS: Record<string, Styles> = {
          pinned: { position: { _: 'static', '@own(pin)': 'sticky' } },
        };
        const cellStyles = { fill: { _: '#white', '@own(selected)': '#blue' } };
        tasty({
          styles: {
            Cell: { $: '> Body > Row >', ...CELL_STYLES },
            HeaderCell: { $: '> Head > Row >', ...CELL_STYLES },
          },
        });
      `,
    },
    {
      code: `
        import { tasty, mergeStyles, type Styles } from '@tastyle/react';
        const CELL = mergeStyles(BASE, { fill: { _: '#white', '@own(:hover)': '#blue' } });
        const ROW: Styles = wide ? { fill: { _: '#white', '@own(:hover)': '#blue' } } : {};
        const head = () => ({ fill: { _: '#white', '@own(:hover)': '#blue' } }) satisfies Styles;
        function foot() {
          return { fill: { _: '#white', '@own(:hover)': '#blue' } } satisfies Styles;
        }
        tasty({ styles: { Cell: CELL, Row: ROW, Head: head(), Foot: foot() } });
      `,
    },
    // A component decides where a prop such as inputStyles goes.
    {
      code: `
        import { mergeStyles } from '@tastyle/react';
        const a = <Field inputStyles={{ fill: { _: '#white', '@own(:hover)': '#blue' } }} />;
        const b = <Field inputStyles={wide ? { fill: { _: '#white', '@own(:hover)': '#blue' } } : null} />;
        const c = <Field inputStyles={mergeStyles(base, { fill: { _: '#white', '@own(:hover)': '#blue' } })} />;
      `,
    },
    // So may a recipe, which a sub-element can name.
    {
      code: `
        import { configure } from '@tastyle/react';
        configure({
          recipes: { row: { fill: { _: '#white', '@own(:hover)': '#blue' } } },
        });
      `,
    },
    // Non-tasty code is ignored
    {
      code: `
        const obj = { fill: { '@own(:hover)': 'red' } };
      `,
    },
  ],
  invalid: [
    {
      code: `
        import { mergeStyles } from '@tastyle/react';
        const a = <Field styles={wide ? { fill: { _: '#white', '@own(:hover)': '#blue' } } : null} />;
        const b = <Field styles={mergeStyles(base, { fill: { _: '#white', '@own(:hover)': '#blue' } })} />;
      `,
      errors: [{ messageId: 'ownAtRoot' }, { messageId: 'ownAtRoot' }],
      output: `
        import { mergeStyles } from '@tastyle/react';
        const a = <Field styles={wide ? { fill: { _: '#white', ':hover': '#blue' } } : null} />;
        const b = <Field styles={mergeStyles(base, { fill: { _: '#white', ':hover': '#blue' } })} />;
      `,
    },
    // @own() at root level
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            '@own(:hover)': '#blue',
          },
        }});
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          fill: {
            _: '#white',
            ':hover': '#blue',
          },
        }});
      `,
      errors: [{ messageId: 'ownAtRoot' }],
    },
    // @own() in complex expression at root
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          transform: {
            _: 'scale(1)',
            '@parent(:hover) & !@own(:hover)': 'scale(0.95)',
          },
        }});
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          transform: {
            _: 'scale(1)',
            '@parent(:hover) & !:hover': 'scale(0.95)',
          },
        }});
      `,
      errors: [{ messageId: 'ownAtRoot' }],
    },
    // Every @own() term is unwrapped on its own, and a term with operators
    // inside stays grouped.
    ...[
      [
        '@own(kind=selection) | @own(kind=actions)',
        'kind=selection | kind=actions',
      ],
      ['@own(pin-edge) & @own(pin=start)', 'pin-edge & pin=start'],
      [
        '@own(cell-selected) & @own(pin-edge) & @own(pin=end)',
        'cell-selected & pin-edge & pin=end',
      ],
      ['@own(pin=start | pin=end)', 'pin=start | pin=end'],
      ['@own(hovered | focused) & active', '(hovered | focused) & active'],
      ['!@own(hovered & focused) | active', '!(hovered & focused) | active'],
      ['@own(hovered, focused)', 'hovered, focused'],
      ['@own(hovered, focused) & active', '(hovered, focused) & active'],
    ].map(([before, after]) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { _: '#white', '${before}': '#blue' } } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: { _: '#white', '${after}': '#blue' } } });
      `,
      errors: [{ messageId: 'ownAtRoot' as const }],
    })),
    // No fix when the map has the bare key too, or may have it: JavaScript
    // would move the value to the place of the first one, before `pressed`.
    ...[
      `'_': '1x', hovered: '2x', pressed: '3x', '@own(hovered)': '4x'`,
      `'_': '1x', 'hovered, focused': '2x', pressed: '3x', '@own(hovered, focused)': '4x'`,
      `...BASE, pressed: '3x', '@own(hovered)': '4x'`,
      `[STATE]: '2x', pressed: '3x', '@own(hovered)': '4x'`,
    ].map((map) => ({
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { padding: { ${map} } } });
      `,
      output: null,
      errors: [{ messageId: 'ownAtRoot' as const }],
    })),
  ],
});

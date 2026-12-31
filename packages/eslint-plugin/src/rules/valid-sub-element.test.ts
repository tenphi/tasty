import { RuleTester } from '@typescript-eslint/rule-tester';
import { fileURLToPath } from 'node:url';
import rule from './valid-sub-element.js';

const tester = new RuleTester({
  defaultFilenames: {
    ts: fileURLToPath(
      new URL(
        '../../test/fixtures/style-functions/component.ts',
        import.meta.url,
      ),
    ),
    tsx: fileURLToPath(
      new URL(
        '../../test/fixtures/style-functions/component.tsx',
        import.meta.url,
      ),
    ),
  },
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const styles = (selector: string) =>
  `import { tasty } from '@tastyle/react'; tasty({ styles: { Heading: { $: ${JSON.stringify(selector)}, preset: 'h1' } } });`;
const rootError = (name = 'Heading', selector = '&:is(h1)') => ({
  messageId: 'subElementTargetsRoot' as const,
  data: { name, selector },
});

tester.run('valid-sub-element', rule, {
  valid: [
    `import { tasty } from '@tastyle/react';
     tasty({ elements: { X: 'span', ControlGroup2: 'div', [dynamic]: 'i' },
       styles: { ControlGroup2: { order: { _: 0, '@parent(Control-Group, >)': 1, ':has(> Control-Group)': 2 } } } });`,
    styles('> Control-Group'),
    styles('& Control-Group'),
    `import { tasty } from 'other'; tasty({ elements: { 'Control-Group': 'div' } });`,
    `import { tasty } from '@tastyle/react';
     function render(tasty) { tasty({ elements: { control: 'div' } }); }`,
    // A binding to a style object is accepted, whether or not it can be read.
    `
      import { tasty, type Styles } from '@tastyle/react';
      import { SHARED_STYLES } from './shared';
      const ADD_STYLES: Styles = { fill: '#purple' };
      const ALIAS = ADD_STYLES;
      tasty({ styles: { Prefix: ADD_STYLES, Suffix: ALIAS, Icon: SHARED_STYLES, Body: theme.body, Footer: getStyles(), Off: false } });
    `,
    `
      import type { Styles } from '@tastyle/react';
      export const ITEM_STYLES: Styles = { Prefix: ADD_STYLES };
    `,
    ...[
      'h1',
      '>h1',
      '@',
      '>@',
      '>Body>Heading',
      'h1 >',
      'h1 *',
      '.heading',
      '[data-element="Heading"]',
      '&::before',
      '&::after',
      '&::marker',
      '&::part(label)',
      '&:before',
      '&:after',
      '&:first-line',
      '&:first-letter',
      '&:is(h1)::before',
      '&:hover::before',
      '&::before, &::after',
      '&>h1',
      '&:is(h1)>span',
      '& :is(h1)',
      '&:is(h1) :is(h2)',
      '&:is(h1) .heading',
      '&.heading .active',
      '',
      '[data-label="&:is(h1)"]',
    ].map(styles),
    `const metadata = { Heading: { $: '&:is(h1)' } };`,
    `import { tasty } from 'unrelated'; tasty({ styles: { Heading: { $: '&:is(h1)' } } });`,
    `const styles: CSSProperties = { Heading: { $: '&:is(h1)' } };`,
    `import { tasty } from '@tastyle/react'; tasty({ styles: { $: '&:is(h1)' }, variants: { Level1: { $: '&:is(h1)', preset: 'h1' } } });`,
    `import { tastyStatic } from '@tastyle/compiler/static'; tastyStatic('&:is(h1)', { preset: 'h1' });`,
    `import { tasty } from '@tastyle/react'; tasty({ styles: { Heading: { $: dynamic }, Other: { $: \`&:is(\${tag})\` } } });`,
    `const story = { args: { styles: { fill: { Heading: { $: '&:is(h1)' } } } } };`,
    `import { tasty } from '@tastyle/react'; function render(tasty) { tasty({ styles: { Heading: { $: '&:is(h1)' } } }); }`,
    `import { tasty } from '@tastyle/react'; tasty({ styles: { '@font-face': { Heading: { $: '&:is(h1)' } } } });`,
    `import { tasty } from '@tastyle/react'; tasty({ styles: { Heading: { [dynamic]: '&:is(h1)' }, [elementName]: { $: '&:is(h1)' } } });`,
    `import { defineComponent } from '@my-org/styling'; defineComponent('Card', { props: { Heading: { $: '&:is(h1)' } } });`,
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          Title: { preset: 'h3' },
          Content: { color: '#text' },
        }});
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          Fill: false,
        }});
      `,
    },
    // `null` disables a sub-element like `false`, and resets it in a later layer.
    ...[
      `import { tasty } from '@tastyle/react'; tasty({ styles: { Title: null } });`,
      `import { tasty } from '@tastyle/react'; tasty(Base, { styles: { Title: null, Icon: void 0 } });`,
      `import { mergeStyles } from '@tastyle/react'; mergeStyles({ Title: { color: '#dark' } }, { Title: null });`,
      `const node = <Card styles={{ Title: null }} />;`,
      `import { tasty } from '@tastyle/react'; const NONE = null; tasty({ styles: { Title: NONE as null } });`,
    ].map((code) => ({ code })),
    {
      code: `import { mergeStyleLayers } from './styles'; mergeStyleLayers({ Title: { color: null } }, { Title: null });`,
      settings: { tasty: { mergeFunctions: ['mergeStyleLayers'] } },
    },
  ],
  invalid: [
    {
      code: `import { tasty } from '@tastyle/react';
        tasty({ elements: { 'Control-Group': 'div' },
          styles: { Outer: { 'Control-Group': { order: 1 } } } });`,
      errors: [
        { messageId: 'invalidName', data: { name: 'Control-Group' } },
        { messageId: 'invalidName', data: { name: 'Control-Group' } },
      ],
    },
    {
      code: `import { tasty as make } from '@tastyle/react';
        make(Base, { elements: { control: 'div', ['Body_2']: 'section' } as const });`,
      errors: [
        { messageId: 'invalidName', data: { name: 'control' } },
        { messageId: 'invalidName', data: { name: 'Body_2' } },
      ],
    },
    ...[
      '&:is(h1)',
      '&:where(h1)',
      '&:is(h1,h2)',
      '&:is(:where(h1))',
      '&:is(h1).heading',
      '&:is(::before)',
      '&.heading',
      '&[data-level="1"]',
      '&::before, &:is(h1)',
      '&:is(h1), &::before',
    ].map((selector) => ({
      code: styles(selector),
      output: null,
      errors: [
        rootError(
          'Heading',
          selector.includes(', &') || selector.startsWith('&::before,')
            ? '&:is(h1)'
            : selector,
        ),
      ],
    })),
    ...(
      [
        [
          '::before',
          'Selector affix "::before" has no element before it. Write "&::before" for the element itself, "@::before" for this sub-element, or "*::before" for every descendant.',
        ],
        [
          '.dark &',
          `Selector affix ".dark &" has "&" after its start. "&" is the root, so it can only come first. Write what is around the root as a state: fill: { '@parent(.dark)': … }.`,
        ],
        [
          '&',
          'Selector affix "&" is the root itself. Write the styles of "Heading" in the root.',
        ],
        [
          '&Body>',
          'Selector affix "&Body>" needs a space or a combinator before "Body".',
        ],
        ['> >', 'Selector affix "> >" contains consecutive combinators.'],
      ] as const
    ).map(([selector, message]) => ({
      code: styles(selector),
      output: null,
      errors: [{ message }],
    })),
    {
      name: 'six root heading selectors from the reported example',
      code: `import { tasty } from '@tastyle/react'; tasty({ styles: {
        Level1: { $: "&:is(h1)", preset: "h1" },
        Level2: { $: "&:is(h2)", preset: "h2" },
        Level3: { $: "&:is(h3)", preset: "h3" },
        Level4: { $: "&:is(h4)", preset: "h4" },
        Level5: { $: "&:is(h5)", preset: "h5" },
        Level6: { $: "&:is(h6)", preset: "h6" },
      } });`,
      output: null,
      errors: Array.from({ length: 6 }, (_, index) =>
        rootError(`Level${index + 1}`, `&:is(h${index + 1})`),
      ),
    },
    ...[
      `import { tasty as component } from '@tastyle/react'; component(Base, { styles: { Heading: { $: '&:is(h1)' } } });`,
      `import { tasty } from '@tastyle/react'; tasty({ variants: { Active: { Heading: { $: '&:is(h1)' } } } });`,
      `import { tastyStatic } from '@tastyle/compiler/static'; tastyStatic({ Heading: { $: '&:is(h1)' } });`,
      `import { useStyles } from '@tastyle/react'; useStyles({ Heading: { $: '&:is(h1)' } });`,
      `import { useGlobalStyles } from '@tastyle/react'; useGlobalStyles('main', { Heading: { $: '&:is(h1)' } });`,
      `const headingStyles = { Heading: { $: '&:is(h1)' } };`,
      `const styles: Styles = { Heading: { $: '&:is(h1)' } };`,
      `const styles = { Heading: { $: '&:is(h1)' as const } satisfies Styles } satisfies Styles;`,
      `const styles = { Outer: { Heading: { $: '&:is(h1)' } as const } } as Styles;`,
      `const node = <Card styles={{ Heading: { $: '&:is(h1)' } }} />;`,
      `const story = { args: { styles: { Heading: { $: '&:is(h1)' } } } };`,
      `import { tasty } from '@tastyle/react'; tasty({ styles: { Heading: { ['$']: '&:is(h1)' } } });`,
      `import { tasty } from '@tastyle/react'; tasty({ styles: { Heading: { [\`$\`]: \`&:is(h1)\` } } });`,
      `import { tasty } from '@tastyle/react'; tasty({ styles: { ['Heading']: { $: '&:is(h1)' } } });`,
      `import { defineComponent } from '@my-org/styling'; defineComponent('Card', { styles: { Heading: { $: '&:is(h1)' } } });`,
      `import { mergeStyles } from '@my-org/styling'; mergeStyles(base, { Heading: { $: '&:is(h1)' } });`,
    ].map((code) => ({ code, output: null, errors: [rootError()] })),
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { Title: '#purple' } });
      `,
      errors: [{ messageId: 'subElementNotObject' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { WebkitBackgroundClip: 'text' } });
      `,
      errors: [
        {
          messageId: 'vendorProperty',
          data: {
            name: 'WebkitBackgroundClip',
            property: '-webkit-background-clip',
          },
        },
      ],
    },
    {
      // A const binding is followed to the non-object it names.
      code: `
        import { tasty } from '@tastyle/react';
        const TITLE = '#purple';
        tasty({ styles: { Title: TITLE, Items: ['a'] } });
      `,
      errors: [
        {
          messageId: 'subElementNotObject',
          data: { name: 'Title', type: 'a string' },
        },
        {
          messageId: 'subElementNotObject',
          data: { name: 'Items', type: 'an array' },
        },
      ],
    },
    ...Object.entries({
      true: 'a boolean',
      '0': 'a number',
      '10n': 'a bigint',
      '/x/': 'a regular expression',
      '`#purple`': 'a string',
      '() => ({})': 'a function',
      '-1': 'a primitive value',
    }).map(([value, type]) => ({
      code: `import { tasty } from '@tastyle/react'; tasty({ styles: { Title: ${value} } });`,
      errors: [
        {
          messageId: 'subElementNotObject' as const,
          data: { name: 'Title', type },
        },
      ],
    })),
  ],
});

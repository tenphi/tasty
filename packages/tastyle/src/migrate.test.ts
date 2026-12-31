/**
 * What `tastyle migrate` changes in a file and what it reports, rule by rule.
 * `migrate-command.test.ts` runs the command on whole projects.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { findLintConfigs } from '../bin/migrate/lint-config.mjs';
import { readStateNames } from '../bin/migrate/operators.mjs';
import { migrateSource } from '../bin/migrate/source.mjs';
import { readElements } from '../bin/migrate/styles.mjs';

const CORPUS = join(__dirname, '../../../tests/migrate-corpus');
const corpora = readdirSync(CORPUS).filter((name) => name.endsWith('.json'));

interface Options {
  path?: string;
  inTasty?: boolean;
  states?: ReturnType<typeof readStateNames>;
  elements?: ReturnType<typeof readElements>;
}

/** Runs it on a file of a package that has a UI library built on Tasty. */
function migrate(text: string, options: Options = {}) {
  const { path = 'src/App.tsx', inTasty = true, ...project } = options;
  const result = migrateSource(text, path, {
    inTasty,
    libraries: new Set(['@acme/ui']),
    lintConfigs: findLintConfigs(new Map([[path, text]]), new Map()),
    ...project,
  });
  const line = (start: number) => text.slice(0, start).split('\n').length;
  return {
    text: result.text,
    notes: result.notes.map(({ start, kind, detail }) =>
      [`${line(start)} ${kind}`, detail].filter(Boolean).join(' '),
    ),
    unsure: result.keys.filter((key) => key.isUnsure).map((key) => key.key),
    mixed: result.mixed.map(({ start }) => line(start)),
    samples: result.samples.map(line),
    unread: result.unread.map(line),
    styles: result.styles,
  };
}

/** The new text of code that leaves nothing to report. */
function converted(text: string, options?: Options): string {
  const {
    text: newText,
    mixed: _,
    styles: __,
    ...report
  } = migrate(text, options);
  expect(report).toEqual({ notes: [], unsure: [], samples: [], unread: [] });
  return newText;
}

const TASTY = "import { tasty } from '@tenphi/tasty';\n";
const TASTY_V4 = "import { tasty } from '@tastyle/react';\n";

describe('state keys', () => {
  it('renames the default and the floor in one pass', () => {
    expect(
      converted(`${TASTY}tasty({ styles: {
  padding: { _: '1x', '': '2x', hovered: '3x' },
} });`),
    ).toBe(`${TASTY_V4}tasty({ styles: {
  padding: { __: '1x', _: '2x', hovered: '3x' },
} });`);
  });

  it.each([
    ['a quoted floor', `{ '_': 1, '': 2, a: 3 }`, `{ '__': 1, _: 2, a: 3 }`],
    ['double quotes', `{ "": 1, "_": 2, a: 3 }`, `{ _: 1, "__": 2, a: 3 }`],
    [
      'a computed key',
      `{ ['']: 1, ['_']: 2, a: 3 }`,
      `{ ['_']: 1, ['__']: 2, a: 3 }`,
    ],
    ['a template', '{ [``]: 1, a: 2 }', '{ [`_`]: 1, a: 2 }'],
    ['a shorthand', `{ _, '': 2, a: 3 }`, `{ __: _, _: 2, a: 3 }`],
    ['a spread', `{ ...base, '': 1 }`, `{ ...base, _: 1 }`],
    ['a comment', `{ /* '' */ '': 1 }`, `{ /* '' */ _: 1 }`],
  ])('keeps the form of %s', (_name, before, after) => {
    const code = (map: string) => `const styles = { padding: ${map} };`;
    expect(converted(code(before))).toBe(code(after));
  });

  describe('a default is renamed', () => {
    it.each([
      ['in styles', `const cardStyles = { width: { '': 1, big: 2 } };`],
      ['in a function', `const getStyles = () => ({ width: { '': 1 } });`],
      ['in typed code', `const a: Styles = { width: { '': 1 } };`],
      ['after satisfies', `const a = { width: { '': 1 } } satisfies Styles;`],
      ['in a parameter', `function a(styles = { width: { '': 1 } }) {}`],
      ['in an assignment', `card.styles = { width: { '': 1 } };`],
      ['in a class', `class A { static styles = { width: { '': 1 } }; }`],
      ['in a styles prop', `<A styles={{ width: { '': 1 } }} />;`],
      ['in a prop of a style', `<A width={{ '': '1x', big: '2x' }} />;`],
      ['in recipes', `const recipes = { card: { width: { '': 1 } } };`],
      ['in a style, next to a state', `a({ width: { '': 1, '@dark': 2 } });`],
      ['in a token, with a value', `const a = { $gap: { '': '2x', big: 0 } };`],
    ])('%s', (_name, code) => {
      expect(converted(code)).toBe(code.replace("''", '_'));
    });
  });

  // `{ '': '#top', about: '#about' }` has links, `{ '': url, '@acme': url }`
  // registries, and code can look up `rowStyles['']`.
  describe('a default is renamed and listed, when one sign says it', () => {
    it.each([
      ['a style', `const a = { width: { '': 1, big: 2 } };`],
      ['a state', `const a = { '': 1, '@dark': 2 };`],
      ['a selector', `const a = { '': 1, ':hover': 2 };`],
      ['a value of a modifier', `const a = { '': 1, 'size=big': 2 };`],
      ['states without spaces', `const a = { '': 1, 'hovered&!big': 2 };`],
      ['a color token', `const a = { '': '#surface', big: '#text' };`],
      ['a unit', `const a = { '': '2x', big: '1bw solid' };`],
      ['a prop', `<A color={{ '': 'gray', open: 'green' }} />;`],
      ['a name', `const rowStyles = { '': 'row', open: 'row is-open' };`],
      ['a type', `const rows: Record<Status, Styles> = { '': 1, open: 2 };`],
      [
        'the styles around a table',
        `const styles = { width: { '': 1, big: 2 }[size] };`,
      ],
    ])('%s', (_name, code) => {
      expect(migrate(code)).toMatchObject({
        text: code.replace("''", '_'),
        notes: [],
        unsure: [''],
      });
    });
  });

  it('lists both keys of a table of labels', () => {
    const code = (map: string) =>
      `const names: Record<string, string> = ${map};\nconst styles = { width: { '': 1 } };`;
    expect(
      migrate(code(`{ '': 'No status', open: 'Open', _: 'Unknown' }`)),
    ).toMatchObject({ unsure: ['', '_'] });
    expect(
      migrate(code(`{ '': 'No size', 'size=big': 'Big', _: 'Unknown' }`)),
    ).toMatchObject({ unsure: [] });
  });

  describe('a floor without a default is renamed', () => {
    it.each([
      ['in a call', `tasty({ styles: { width: { _: 1, big: 2 } } });`],
      ['in styles', `const cardStyles = { width: { _: 1, big: 2 } };`],
      [
        'on a component',
        `const A = tasty({}); <A width={{ _: 1, big: 2 }} />;`,
      ],
      ['on one of a library', `<Card width={{ _: 1, big: 2 }} />;`],
    ])('%s', (_name, code) => {
      const imports = `import { Card } from '@acme/ui';\n`;
      expect(converted(TASTY + imports + code)).toBe(
        TASTY_V4 + imports + code.replace('_:', '__:'),
      );
    });
  });

  it.each([
    ['a prop', `<Box width={{ _: 1, sm: 1 / 2 }} />;`],
    ['a prop with a token', `<Box bg={{ _: '$surface', md: '$primary' }} />;`],
    ['a map with a state', `const a = { _: 1, '@dark': 2 };`],
    ['compound classes', `const a = { _: 1, '.is-open.is-ready': 2 };`],
    ['a map with a list of states', `const a = { _: 1, 'open, @dark': 2 };`],
    [
      'a table of styles',
      `const rowStyles = { _: { fill: '#a' }, open: { fill: '#b' } };`,
    ],
    [
      'an argument inside of styles',
      `const styles = { fill: match(kind, { file: '#blue', _: '#gray' }) };`,
    ],
  ])('asks about a floor in %s', (_name, code) => {
    expect(migrate(code)).toMatchObject({ text: code, notes: ['1 floorKey'] });
  });

  it.each([
    ['handlers', `const handlers = { '': () => 1, _: () => 2 };`],
    ['routes', `const routes = { '': Home, 'users/:id': User };`],
    ['paths', `const alias = { '': './src', '@/lib': './lib' };`],
    ['separators', `const names = { '': 'None', _: 'Low line', '-': 'Dash' };`],
    ['a call of _', `i18n._('Hello'); const { _ } = lodash;`],
    ['a parameter', `list.map((_: string, i: number) => i);`],
    ['a separator', `id.split('_').join('') === '';`],
    ['a ternary', `const a = b ? '' : c;`],
  ])('does not touch %s', (_name, code) => {
    expect(converted(code)).toBe(code);
  });

  it.each([
    ['a map that nothing explains', `const a = { '': 'Default', big: 'Big' };`],
    ['texts', `const a = { '': '', 'Hello, world': 'Hallo, Welt' };`],
    [
      'a table of styles',
      `const rowStyles = { '': { fill: '#a' }, open: { fill: '#b' } as Styles };`,
    ],
  ])('asks about %s', (_name, code) => {
    expect(migrate(code)).toMatchObject({
      text: code,
      notes: ['1 defaultKey'],
    });
  });

  it('changes nothing in a package without Tasty, and asks about clear maps', () => {
    const code = `const styles = { width: { '': 1, big: 2 } };
const tokens = { '#text': { '': '#black', '@dark': '#white' } };
<Box width={{ _: 1, sm: 1 / 2 }} />;`;
    expect(migrate(code, { inTasty: false })).toMatchObject({
      text: code,
      notes: ['2 defaultKey'],
    });
  });
});

/** `tests/migrate-css.test.ts` has the CSS of what the command rewrites. */
describe('styles that Tasty 4 reads in another way', () => {
  const inTasty = (code: string) => TASTY + code;
  const inV4 = (code: string) => TASTY_V4 + code;

  it.each([
    [
      'a state map',
      `const cardStyles = { scrollbar: { '': 'styled', big: 'tiny' } };`,
      `const cardStyles = { scrollbar: { _: 'thin', big: 'thin' } };`,
    ],
    [
      'a condition',
      `const a: Styles = { scrollbar: b ? "styled" : c || \`tiny\` };`,
      `const a: Styles = { scrollbar: b ? "thin" : c || \`thin\` };`,
    ],
    [
      'a prop of a component',
      `const A = tasty({}); <A scrollbar="styled" />;`,
      `const A = tasty({}); <A scrollbar="thin" />;`,
    ],
    [
      'a sub-element of a prop',
      `<A titleStyles={{ Icon: { scrollbar: 'styled' } }} />;`,
      `<A titleStyles={{ Icon: { scrollbar: 'thin' } }} />;`,
    ],
  ])('changes a value in %s', (_name, before, after) => {
    expect(converted(inTasty(before))).toBe(inV4(after));
  });

  it('counts the changes, and lists those that may show a mistake', () => {
    const code = `tasty({ styles: {
  scrollbar: 'styled',
  transition: 'opacity ease-in 0.2s',
  borderTop: { '': '1bw', open: '1bw solid #a' },
  Icon: { $: 'h1 .active' },
} });`;
    expect(migrate(inTasty(code))).toMatchObject({
      styles: 4,
      notes: [
        "4 timeAfterEasing transition: 'opacity ease-in 0.2s' → 'opacity ($opacity-transition, $transition) ease-in 0.2s'",
        "5 borderSide borderTop: '1bw' → '1bw none'",
        "6 affix $: 'h1 .active' → 'h1.active'",
      ],
    });
  });

  it('leaves a value alone that has no words', () => {
    const code = inTasty(
      `tasty({ styles: { borderTop: '(', borderLeft: ',' } });`,
    );
    expect(migrate(code).notes).toEqual([]);
  });

  it.each([
    [
      'of its own',
      `{
  '&::before': {
    content: '""',
  },
}`,
      `{
  Before: {
    $: '&::before',
    content: '""',
  },
}`,
    ],
    [
      'of a sub-element',
      `{ Icon: { ["&:hover::-moz-selection"]: { color: 'red' } } }`,
      `{ Icon: { HoverMozSelection: { $: "&:hover::-moz-selection", color: 'red' } } }`,
    ],
    [
      'with an argument',
      `{ '&::part(label)': {} }`,
      `{ PartLabel: { $: '&::part(label)',} }`,
    ],
    [
      'in a list',
      `{ '&:hover::after, &:focus::after': { color: 'red' } }`,
      `{ HoverAfterFocusAfter: { $: '&:hover::after, &:focus::after', color: 'red' } }`,
    ],
    [
      'with the name of an element',
      `{ Marker: { order: 1 }, '&::marker': { color: 'red' } }`,
      `{ Marker: { order: 1 }, PseudoMarker: { $: '&::marker', color: 'red' } }`,
    ],
  ])('gives a pseudo-element %s a name', (_name, before, after) => {
    const code = (styles: string) => `tasty({ styles: ${styles} });`;
    expect(converted(inTasty(code(before)))).toBe(inV4(code(after)));
  });

  it('knows the elements of other files', () => {
    const elements = readElements([
      `tasty({ styles: { Marker: { order: 1 } } });`,
      `<b data-element="After" />; const styles = { Before: { $: '&::before' } };`,
    ]);
    expect([...elements]).toEqual(['Marker', 'After']);
    const code = `tasty({ styles: { '&::marker': {} } });`;
    expect(converted(inTasty(code), { elements })).toBe(
      inV4(`tasty({ styles: { PseudoMarker: { $: '&::marker',} } });`),
    );
  });

  it.each([
    ['a name that is taken', `{ Before: dot, '&::before': {} }`],
    ['a value from another place', `{ '&::before': dot }`],
    ['a sub-element in its selector', `{ '&:has(Icon)::before': {} }`],
  ])('leaves a pseudo-element with %s to a person', (_name, styles) => {
    const code = `tasty({ styles: ${styles} });`;
    expect(migrate(inTasty(code))).toMatchObject({
      text: inV4(code),
      notes: ['2 selectorKey'],
    });
  });

  it('reports code that reads the styles of a pseudo-element by the old key', () => {
    const code = inTasty(`const base = { '&::before': { color: 'red' } };
tasty({ styles: { '&::before': { ...base['&::before'], top: 0 } } });
const { '&:hover::marker': marker, ...rest } = base;
base['&:hover'], base[key], base[\`&::\${key}\`], base.color;`);
    const elements = new Set(['HoverMarker']);
    expect(migrate(code, { elements }).notes).toEqual([
      "3 selectorUse '&::before' → Before",
      "4 selectorUse '&:hover::marker' → PseudoHoverMarker",
    ]);
    expect(migrate(code, { inTasty: false }).notes).toEqual([]);
  });

  describe('adds the base to a side or a limit', () => {
    it.each([
      [
        'on its own line',
        `tasty({ styles: {
  color: 'red',
  paddingTop: '1x', paddingLeft: '2x',
  minWidth: 0,
} });`,
        `tasty({ styles: {
  color: 'red',
  padding: 0,
  paddingTop: '1x', paddingLeft: '2x',
  width: 'auto',
  minWidth: 0,
} });`,
      ],
      [
        'with the line break of the file',
        `useStyles({\r\n  paddingTop: '1x',\r\n});\r\n`,
        `useStyles({\r\n  padding: 0,\r\n  paddingTop: '1x',\r\n});\r\n`,
      ],
      [
        'with a value in every state',
        `useStyles({ minHeight: { '': '4x', big: a ? 1 : 2 } });`,
        `useStyles({ height: 'auto', minHeight: { _: '4x', big: a ? 1 : 2 } });`,
      ],
      [
        'in the states without one',
        `tasty({ styles: { padding: { '': '1x', a: null }, paddingTop: '2x', width: { a: '9x' }, maxWidth: '4x', height: null, minHeight: 0 } });`,
        `tasty({ styles: { padding: { _: '1x', a: 0 }, paddingTop: '2x', width: { _: 'auto', a: '9x' }, maxWidth: '4x', height: 'auto', minHeight: 0 } });`,
      ],
      [
        'in static styles',
        `tastyStatic('.a', { Icon: { marginTop: 0 } });`,
        `tastyStatic('.a', { Icon: { margin: 0, marginTop: 0 } });`,
      ],
      [
        'in global styles',
        `configure({ globalStyles: { body: { scrollPaddingTop: '8x' } } });`,
        `configure({ globalStyles: { body: { scrollPadding: 0, scrollPaddingTop: '8x' } } });`,
      ],
    ])('%s', (_name, before, after) => {
      const names = 'tasty, useStyles, tastyStatic, configure';
      const code = (text: string, name: string) =>
        `import { ${names} } from '${name}';\n${text}`;
      expect(converted(code(before, '@tenphi/tasty'))).toBe(
        code(after, '@tastyle/react'),
      );
    });
  });

  // These go over styles that are in another place, or take some from there.
  it.each([
    ['an extension', `tasty(Button, { styles: { paddingTop: '1x' } });`],
    ['a prop', `<Button styles={{ paddingTop: '1x' }} />;`],
    ['a variant', `tasty({ variants: { a: { paddingTop: '1x' } } });`],
    ['a recipe', `const recipes = { a: { paddingTop: '1x' } };`],
    ['a variable', `const cardStyles = { paddingTop: '1x' };`],
    ['styles with a spread', `tasty({ styles: { ...a, paddingTop: '1x' } });`],
    [
      'styles with a recipe',
      `tasty({ styles: { recipe: 'a', paddingTop: '1x' } });`,
    ],
    [
      'a map without a default',
      `tasty({ styles: { maxWidth: { big: '9x' } } });`,
    ],
    [
      'a state in which the base has no value',
      `tasty({ styles: { width: { big: '9x' }, maxWidth: { small: '4x' } } });`,
    ],
  ])('asks about a side or a limit in %s', (_name, code) => {
    expect(migrate(inTasty(code))).toMatchObject({
      text: inV4(code),
      notes: ['2 loneSide'],
    });
  });

  it.each([
    ['a side with its base', `{ padding: '2x', paddingTop: '1x' }`],
    [
      'a side in the states of its base',
      `{ padding: { a: '2x' }, paddingTop: { a: '1x' } }`,
    ],
    ['a side that browsers ignored', `{ paddingTop: 'inherit' }`],
    [
      'styles that keep their winner',
      `{ padding: 0, paddingInline: 0, Icon: { border: 0, borderColor: 'red', outlineOffset: 0, outline: 0, paddingTop: 0, padding: 0 } }`,
    ],
    ['a side without a value', `{ paddingTop: false, marginTop: undefined }`],
    ['a selector with an element', `{ '&:hover': {}, '& > a': {} }`],
    ['values that stay', `{ transition: 'fill 0.2s ease 1s', border: '1bw' }`],
    ['what Tasty warns about', `{ width: 'maxx 1x', color: '#a #b.' }`],
    ['an empty state without a default', `{ width: { big: null } }`],
    ['an empty default', `{ width: { _: null, big: '1x' } }`],
    ['a time in a variable', '{ transition: `fill ${time} ease` }'],
    ['a value with parts', '{ border: `${size} solid`, borderTop: 0 }'],
  ])('does not touch %s', (_name, styles) => {
    const code = `tasty({ styles: ${styles} });`;
    const { text, notes } = migrate(inTasty(code.replace('_:', "'':")));
    expect({ text, notes }).toEqual({ text: inV4(code), notes: [] });
  });

  it.each([
    ['a style prop', `<a style={{ paddingTop: 1, border: '' }} />;`],
    [
      'an object that goes to one',
      `const aStyles = { border: '' }; <a style={aStyles} />;`,
    ],
    [
      'a function that goes to one',
      `function getStyles() { return { border: '' }; } <a style={{ ...getStyles(), top: 0 }} />;`,
    ],
    [
      'styles of the DOM',
      `const aStyles = { border: '' }; Object.assign(a.style, aStyles); setStyle(a, { border: '' });`,
    ],
    ['an object with its type', `const a: CSSProperties = { marginTop: 1 };`],
    ['a style of plain CSS', `tasty({ style: { marginTop: 1 } });`],
    ['a test of the CSS', `expect(a).toHaveStyle({ marginTop: '1px' });`],
    [
      'an object for a prop of another library',
      `const cardStyles = { '&::before': {} }; <div css={cardStyles} />;`,
    ],
    [
      'a function of another library',
      `import { css } from '@emotion/css'; const getStyles = () => ({ card: css({ '&::before': {}, outline: 'thin' }) });`,
    ],
    [
      'a hook of another library',
      `import { makeStyles } from '@mui/styles'; const useStyles = makeStyles(() => ({ root: { '&::before': {}, marginTop: 1 } }));`,
    ],
    [
      'a component of another library',
      `import { Box, Input } from '@mantine/core'; const boxStyles = { '&::before': {} }; <Box sx={[boxStyles]}><Input styles={{ '&::before': {} }} /></Box>;`,
    ],
    ['other objects', `const chart = { marginTop: 1, transition: b };`],
  ])('does not touch %s', (_name, code) => {
    expect(converted(inTasty(code))).toBe(inV4(code));
  });

  it('does not touch a package without Tasty', () => {
    const code = `const styles = { paddingTop: 1, scrollbar: 'styled' };`;
    expect(converted(code, { inTasty: false })).toBe(code);
  });

  it('finds a value in the same file, and asks about others', () => {
    const code = `import { SLOW } from './times';
const FAST = 'opacity 0.1s ease', LATE = 'opacity ease 0.1s';
const LINE = '2bw #a, 1bw top';
tasty({ styles: {
  transition: { '': FAST, a: LATE, b: SLOW, c: \`opacity ease \${SLOW}\` },
  border: { '': '1bw', a: LINE, b: getLine() },
  borderTop: { '': '1bw solid #a', a: '$line' },
} });`;
    expect(migrate(inTasty(code)).notes).toEqual([
      '6 openTransition',
      '6 openTransition',
      '6 openTransition',
      '7 openBorder',
      '7 openBorder',
      '8 openBorderSide',
    ]);
  });

  it.each([
    ['& h1', '2 lostElement'],
    ['h1, & h2', '2 lostElement'],
  ])('asks about the selector %s', (affix, note) => {
    const code = `tasty({ styles: { Icon: { $: '${affix}' } } });`;
    expect(migrate(inTasty(code))).toMatchObject({
      text: inV4(code),
      notes: [note],
    });
  });

  it.each([
    ['styles', `const a = { border: '2bw, #a top' }; tasty({ styles: a });`],
    [
      'a spread',
      `const a = { border: '2bw, #a top' }; tasty({ styles: { ...a } });`,
    ],
    [
      'a prop',
      `const a = { border: '2bw, #a top' }; <Card styles={b ? a : c} />;`,
    ],
    [
      'a variant',
      `const a = { border: '2bw, #a top' }; tasty({ variants: { a } });`,
    ],
    [
      'variants',
      `const a = { b: { border: '2bw, #a top' } }; tasty({ variants: a });`,
    ],
    [
      'a part',
      `const a = { b: { border: '2bw, #a top' } }; tasty({ styles: a.b });`,
    ],
    [
      'a recipe',
      `const a = { border: '2bw, #a top' }; configure({ recipes: { a } });`,
    ],
    [
      'a function',
      `const a = () => ({ border: '2bw, #a top' }); tasty({ styles: a() });`,
    ],
    [
      'a declared function',
      `function a() { return { border: '2bw, #a top' }; } tasty({ styles: a() });`,
    ],
  ])('reads an object that goes to %s', (_name, code) => {
    expect(converted(inTasty(code))).toBe(
      inV4(code.replace('#a top', '1bw #a top')),
    );
  });

  it.each([
    [
      'of another function',
      `const a = { border: '2bw, #a top' }; (a) => tasty({ styles: a });`,
    ],
    [
      'of another key',
      `const a = { b: { border: '2bw, #a top' }, c: {} }; tasty({ styles: a.c });`,
    ],
    [
      'that calls itself',
      `const a = () => ({ border: '2bw, #a top', b: a() });`,
    ],
  ])('does not take an object %s for styles', (_name, code) => {
    expect(converted(inTasty(code))).toBe(inV4(code));
  });

  it('asks about two styles for the same thing', () => {
    const code = `tasty({ styles: {
  padding: 0, inlinePadding: 1,
  Icon: {
    borderColor: 'red', border: 0,
    width: 1, inlineSize: 2,
  },
  Row: { borderTopColor: 'red', borderTop: 0 },
} });`;
    expect(migrate(inTasty(code)).notes).toEqual([
      '3 otherWinner inlinePadding over padding',
      '5 otherWinner borderColor over border',
      '6 otherWinner width over inlineSize',
      '8 otherWinner borderTopColor over borderTop',
    ]);
  });

  // On the element itself, Tasty 3 sorted the styles by name.
  it.each([
    [`borderColor: 'red', borderBottomColor: 'blue'`, true, false],
    [`borderBottomColor: 'red', borderColor: 'blue'`, true, true],
    [`borderTopColor: 'red', borderColor: 'blue'`, false, true],
    [`alignSelf: 'end', placeSelf: 'start'`, true, true],
    [`columnCount: 2, columns: 'auto'`, true, true],
    [`flexDirection: 'row', flexFlow: 'column'`, true, true],
    [`flexWrap: 'wrap', flexFlow: 'column'`, false, true],
    [`columnRuleColor: 'red', ruleColor: 'blue'`, true, true],
    [`gridColumns: '1fr', gridTemplate: '1fr / 2fr'`, true, true],
    [`maskSize: '1px', '-webkit-mask': 'none'`, false, true],
    // The CSS of a style of Tasty came first there.
    [`borderRadius: '1px', radius: '2px'`, false, true],
    // These set different things.
    [`flexDirection: 'row', flex: 1`, false, false],
    [`borderImageWidth: 1, borderWidth: 2`, false, false],
    [`maskBorderMode: 'alpha', maskMode: 'alpha'`, false, false],
  ])('asks about { %s }', (styles, onElement, inside) => {
    const isAsked = (code: string) =>
      migrate(inTasty(`tasty({ styles: { ${code} } });`)).notes.length > 0;

    expect(isAsked(styles)).toBe(onElement);
    expect(isAsked(`Icon: { ${styles} }`)).toBe(inside);
  });

  it('keeps and reports a map in a sub-element of a sub-element', () => {
    const code = `<Card styles={{ Row: { Icon: {
  color: { a: 'red' },
  order: undefined,
  recipe: 'b',
} } }} />;`;
    expect(migrate(inTasty(code))).toMatchObject({
      text: inV4(
        code.replace('{ a:', '{ _: false, a:').replace('undefined', 'null'),
      ),
      notes: ['3 nestedMap', '5 nestedRecipe'],
    });
    const own = `tasty({ styles: { Row: { Icon: { order: undefined } } } });`;
    expect(converted(inTasty(own))).toBe(inV4(own));
  });

  it('asks about a map in a sub-element that a variant sets too', () => {
    const code = (base: string) =>
      `tasty({ styles: ${base}, variants: { a: { order: 1, Icon: { order: 2 } } } });`;
    const notesOf = (base: string) => migrate(inTasty(code(base))).notes;
    expect(notesOf(`{ Icon: { order: { a: 1 } } }`)).toEqual(['2 overVariant']);
    expect(notesOf(`{ order: { a: 1 }, Icon: { order: { '': 1 } } }`)).toEqual(
      [],
    );
  });

  it('asks about a value of Tasty in a state', () => {
    const code = (value: string) =>
      `tasty({ styles: { width: { '@(card, $size=${value})': '1x' } } });`;
    expect(migrate(inTasty(code('2x'))).notes).toEqual(['2 rawStateValue']);
    expect(migrate(inTasty(code('#a'))).notes).toEqual(['2 rawStateValue']);
    expect(migrate(inTasty(code('big'))).notes).toEqual([]);
  });
});

describe('states without a value', () => {
  it('keeps the value of a floor alone, which was the default', () => {
    expect(
      migrate(`const styles = {
  fill: { _: '#a', '': '#b' },
  color: {
    '': '#b',
    _: '#a',
  },
};`),
    ).toMatchObject({
      text: `const styles = {
  fill: { _: '#a' },
  color: {
    _: '#a',
  },
};`,
      notes: ['2 ignoredDefault', '4 ignoredDefault'],
      styles: 2,
    });
  });

  it.each([
    ['null', `{ '': 1, a: null }`, `{ _: 1, a: false }`],
    ['undefined', `{ '': 1, a: undefined }`, `{ _: 1, a: false }`],
    ['a floor', `{ '': 1, a: null, _: 2 }`, `{ _: 1, a: false, __: 2 }`],
    [
      'a floor that shows only in a state',
      `{ '': 1, a: undefined, _: 2 }`,
      `{ _: 1, a: false, __: 2 }`,
    ],
    ['no default', `{ a: null }`, `{ a: null }`],
    ['an empty default', `{ '': null, a: null }`, `{ _: null, a: null }`],
    ['false', `{ '': 1, a: false }`, `{ _: 1, a: false }`],
    ['a state below it', `{ b: 1, a: null }`, `{ b: 1, a: false }`],
    ['a state above it', `{ a: null, b: 1 }`, `{ a: null, b: 1 }`],
    ['an undefined default', `{ '': undefined, a: 1 }`, `{ _: false, a: 1 }`],
    [
      'conditions',
      `{ '': b ? 1 : undefined, a: b ? 2 : null, c: b && (d ?? undefined) }`,
      `{ _: b ? 1 : false, a: b ? 2 : false, c: b && (d ?? false) }`,
    ],
  ])('keeps the CSS of a map with %s', (_name, before, after) => {
    const code = (map: string) => `tasty({ styles: { opacity: ${map} } });`;
    expect(converted(TASTY + code(before))).toBe(TASTY_V4 + code(after));
  });

  // Their names end as those of objects with styles do.
  it.each(['fontStyle', 'listStyle', 'borderBlockStartStyle'])(
    'reads a map of %s as that of a style',
    (name) => {
      const code = (map: string) => `tasty({ styles: { ${name}: ${map} } });`;
      expect(
        converted(TASTY + code(`{ '': a, open: b, 'open & big': undefined }`)),
      ).toBe(TASTY_V4 + code(`{ _: a, open: b, 'open & big': false }`));
    },
  );

  it('leaves the styles in a prop that is named like a style', () => {
    const props = `<List listStyle={{ padding: undefined }} />;`;
    expect(converted(TASTY + props)).toBe(TASTY_V4 + props);
  });

  it.each([
    [
      'keeps a floor alone, which is the default then',
      `{ _: true, '@(w > 40x)': false }`,
      `{ _: true, '@(w > 40x)': false }`,
    ],
    [
      'keeps a state without a value',
      `{ _: a, b: null, c: undefined, d: !e }`,
      `{ _: a, b: null, c: undefined, d: !e }`,
    ],
    [
      'removes a floor next to a default',
      `{ _: true, '': false, a: true }`,
      `{ _: false, a: true }`,
    ],
  ])('%s, where hide: false shows the element', (_name, before, after) => {
    const code = (map: string) => `tasty({ styles: { hide: ${map} } });`;
    expect(migrate(TASTY + code(before))).toMatchObject({
      text: TASTY_V4 + code(after),
      notes: ['2 hideFloor'],
    });
  });

  it('renames a floor of hide that nothing shows', () => {
    const code = (map: string) => `tasty({ styles: { hide: ${map} } });`;
    expect(converted(TASTY + code(`{ _: true, a: null }`))).toBe(
      TASTY_V4 + code(`{ __: true, a: null }`),
    );
    expect(converted(TASTY + code(`{ _: false, a: true, b: false }`))).toBe(
      TASTY_V4 + code(`{ __: false, a: true, b: false }`),
    );
  });

  // Here, null removes the state in both versions.
  it.each([
    ['an extension', (map) => `tasty(Card, { styles: { order: ${map} } });`],
    ['a prop', (map) => `<Card styles={{ order: ${map} }} />;`],
    ['a style prop', (map) => `<Card order={${map}} />;`],
    ['a variant', (map) => `tasty({ variants: { a: { order: ${map} } } });`],
    ['later styles', (map) => `mergeStyles(card, { order: ${map} });`],
    [
      'styles with a recipe',
      (map) => `tasty({ styles: { recipe: 'a', order: ${map} } });`,
    ],
    [
      'an object that goes to a prop',
      (map) => `const a = { order: ${map} }; <Card styles={a} />;`,
    ],
  ] satisfies [string, (map: string) => string][])(
    'keeps a null in %s',
    (_name, code) => {
      const names = 'Card, mergeStyles, tasty';
      const file = (map: string, name: string) =>
        `import { ${names} } from '${name}';\n${code(map)}`;
      expect(
        converted(file(`{ '': 1, a: null, b: undefined }`, '@tenphi/tasty')),
      ).toBe(file(`{ _: 1, a: null, b: false }`, '@tastyle/react'));
      expect(converted(file(`{ '': undefined, a: 1 }`, '@tenphi/tasty'))).toBe(
        file(`{ _: false, a: 1 }`, '@tastyle/react'),
      );
    },
  );

  it.each([
    [
      'a recipe',
      `configure({ recipes: { a: { order: { '': 1, a: null } } } });`,
    ],
    ['an export', `export const styles = { order: { '': 1, a: null } };`],
  ])('asks about a null in %s', (_name, code) => {
    expect(migrate(code)).toMatchObject({
      text: code.replace("''", '_'),
      notes: ['1 nullState'],
    });
  });

  // In first styles, it kept out the value of the recipe. That is false now.
  it.each([
    ['an element', (styles) => `tasty({ styles: { ${styles} } });`],
    [
      'a sub-element',
      (styles) => `tasty({ styles: { Icon: { ${styles} } } });`,
    ],
    ['a selector', (styles) => `useGlobalStyles('body', { ${styles} });`],
  ] satisfies [string, (styles: string) => string][])(
    'writes false for a null next to the recipe of %s',
    (_name, code) => {
      const styles = `recipe: 'a', order: null, zIndex: b ? 1 : null, Row: null`;
      const file = (styles: string, name: string) =>
        `import { tasty, useGlobalStyles } from '${name}';\n${code(styles)}`;
      expect(converted(file(styles, '@tenphi/tasty'))).toBe(
        file(
          `recipe: 'a', order: false, zIndex: b ? 1 : false, Row: null`,
          '@tastyle/react',
        ),
      );
    },
  );

  it.each([
    ['no recipe', `tasty({ styles: { order: null } });`],
    ['a recipe on top', `tasty({ styles: { recipe: '/ a', order: null } });`],
    ['an extension', `tasty(Card, { styles: { recipe: 'a', order: null } });`],
    ['a prop', `<Card styles={{ recipe: 'a', order: null }} />;`],
    ['a variant', `tasty({ variants: { b: { recipe: 'a', order: null } } });`],
  ])('keeps the null of a style with %s', (_name, code) => {
    expect(converted(TASTY + code)).toBe(TASTY_V4 + code);
  });

  it('asks about a null next to a recipe when false can be wrong', () => {
    const open = `export const styles = { recipe: 'a', order: null };`;
    expect(migrate(open)).toMatchObject({ text: open, notes: ['1 nullState'] });
    // `backgroundColor: false` also turns off the fill of the recipe.
    const longhand = `useStyles({ recipe: 'a', backgroundColor: null });`;
    expect(migrate(longhand)).toMatchObject({
      text: longhand,
      notes: ['1 emptyState'],
    });
  });

  it('asks about an empty state of a style that applies over a shorthand', () => {
    const map = `{ backgroundColor: { '': '#b', a: undefined } }`;
    const code = `<Card styles={${map}} />;`;
    expect(migrate(code)).toMatchObject({
      text: code.replace("''", '_'),
      notes: ['1 emptyState'],
    });
    // Without a fill in the first styles of an element, there is nothing below.
    expect(converted(`${TASTY}tasty({ styles: ${map} });`)).toBe(
      `${TASTY_V4}tasty({ styles: { backgroundColor: { _: '#b', a: false } } });`,
    );
  });
});

describe('other uses of the state keys', () => {
  it.each([
    ['reads', `map[''];`],
    ['tests', `'' in map;`],
    ['tests of own keys', `Object.hasOwn(map, '');`],
    ['lookups in a Map', `map.get('');`],
    ['destructuring', `const { '': light } = map;`],
    ['types', `interface Map { ''?: string }`],
    ['lists', `['', '@dark'].map(read);`],
    ['unions', `type Key = '' | '@dark';`],
    ['pairs', `Object.fromEntries([['', 1], ['@dark', 2]]);`],
    ['arguments', `read(map, ''); read(map, '@dark');`],
    ['comparisons', `a === '' || a === '@dark';`],
    ['cases', `switch (a) { case '': case '@dark': }`],
  ])('reports %s of the default', (_name, code) => {
    expect(migrate(code)).toMatchObject({
      text: code,
      notes: ['1 defaultUse'],
    });
    expect(migrate(code, { inTasty: false }).notes).toEqual([]);
  });

  it.each([
    ['comparisons', `size === '' || size === 'big';`],
    ['lists', `['', 'big'].map(read);`],
    ['unions', `type State = '' | 'big';`],
    ['arguments', `read(map, ''); read(map, 'big');`],
  ])('knows the states of the maps in the file in %s', (_name, code) => {
    const map = `const styles = { width: { '': 1, big: 2 } };\n`;
    expect(migrate(map + code).notes).toEqual(['2 defaultUse']);
    expect(migrate(code).notes).toEqual([]);
  });

  it.each([
    ['key', `Object.keys(map).filter((key) => key !== '');`],
    ['state', `for (const state in map) if ('' == state) continue;`],
    ['stateKey', `const isDefault = entries.find((e) => e.stateKey === '');`],
    ['key in a switch', `switch (key) { case '': return; }`],
    ['state with a fallback', `map[state ?? ''];`],
  ])('reports a comparison of a variable called %s', (_name, code) => {
    expect(migrate(code).notes).toEqual(['1 defaultUse']);
    expect(migrate(code, { inTasty: false }).notes).toEqual([]);
  });

  it.each([
    "key || 'default';",
    'state || `the ${name}`;',
    'key ? `${parent} | ${key}` : parent;',
    'stateKey && map[stateKey];',
    'item.key ? map[item.key]! : null;',
  ])('reports a test whether a state key is empty: %s', (code) => {
    expect(migrate(code).notes).toEqual(['1 defaultTest']);
    expect(migrate(code, { inTasty: false }).notes).toEqual([]);
  });

  it.each([
    ['reads', `map._; map['_'];`, 2],
    ['tests', `'_' in map;`, 1],
    ['types', `interface Map { _?: string }`, 1],
    ['arguments', `read(map, '_');`, 1],
  ])('reports %s of the floor', (_name, code, times) => {
    expect(migrate(code).notes).toEqual(Array(times).fill('1 floorUse'));
    expect(migrate(code, { inTasty: false }).notes).toEqual([]);
  });

  it.each([
    `value === '';`,
    `apiKey === '' || key.trim() === '';`,
    `switch (text) { case '': }`,
    `setText('');`,
    `get(map, 'a.b', '');`,
    `if (key) read(key); if (!state) read(map);`,
    `key ? read(key) : key && item.key;`,
    `state ? 'open' : 'closed'; key ? \`\${value}\` : null;`,
    `value || 'none'; a === b.key ? \`\${b.key}\` : a;`,
    `[''].concat(list);`,
    `id.replace('_', '-') + '_';`,
    `list.map((_, i) => i);`,
  ])('says nothing about %s', (code) => {
    expect(migrate(code).notes).toEqual([]);
  });

  it('lists the comments and strings that show a key', () => {
    const code = `// { '': '2x' }
const sample = "padding: { '': '2x' }";
const code = \`padding: { _: '2x' }\`;
const text = isEmpty ? '' : sample;
const routes = { '': Home, 'users/:id': User };`;
    expect(migrate(code).samples).toEqual([1, 2, 3]);
  });

  it('lists the comments and guides that name a key or a function that is gone', () => {
    const code = `// \`''\` is the default of Tasty.
/** Call setGlobalPredefinedStates() first. */
// \`null\` and \`''\` are no label.
setGlobalPredefinedStates({ '@dark': '@root(dark)' });
const empty = \`''\`;`;
    expect(migrate(code).samples).toEqual([1, 2]);
    expect(migrate(code.replace('Tasty', 'a map')).samples).toEqual([2]);
    expect(migrate(code, { inTasty: false }).samples).toEqual([]);

    const guide = `Tasty calls the default \`''\`, see \`getGlobalRecipes()\`.

\`\`\`js
import { setGlobalPredefinedStates } from '@tenphi/tasty';
setGlobalPredefinedStates({});
\`\`\`
`;
    expect(migrate(guide, { path: 'a.md' })).toMatchObject({
      notes: [expect.stringMatching(/^4 removedExport /)],
      samples: [1, 1, 5],
    });
  });
});

// `&` is read before `^`, `|` and `,` in Tasty 4, and came last in Tasty 3.
describe('states with several operators', () => {
  const inKey = (key: string) =>
    `const SIZE = 'size=big'; tasty({ styles: { fill: { ${key}: 1 } } });`;

  it.each([
    ["'a | b & c'", "'(a | b) & c'"],
    ["'a, b & c'", "'(a, b) & c'"],
    ["'a&b|c'", "'a&(b|c)'"],
    ["'a & b | c ^ !d'", "'a & (b | c ^ !d)'"],
    ["'a ^ b & c ^ d'", "'(a ^ b) & (c ^ d)'"],
    ["'a & (b | c & d)'", "'a & ((b | c) & d)'"],
    ["'@own(a | b & c)'", "'@own((a | b) & c)'"],
    ["'@parent(a, b & c, >)'", "'@parent((a, b) & c, >)'"],
    [
      `':is(.a, .b) | [title="a & b"] & c'`,
      `'(:is(.a, .b) | [title="a & b"]) & c'`,
    ],
    ['[`a | ${SIZE} & c`]', '[`(a | ${SIZE}) & c`]'],
    ["['a | ' + SIZE + ' & c']", "['(a | ' + SIZE + ') & c']"],
    ['[`${`a | b & c`}`]', '[`${`(a | b) & c`}`]'],
    [
      '[`${`a | ${SIZE}` as const} & c`]',
      '[`${`(a | ${SIZE})` as const} & c`]',
    ],
    ["['c & ' + (`a | ` + 'b')]", "['c & ' + (`(a | ` + 'b)')]"],
  ])('get parentheses: %s', (before, after) => {
    const { text, mixed, notes, samples } = migrate(inKey(before));
    expect({ text, mixed, notes, samples }).toEqual({
      text: inKey(after),
      mixed: [1],
      notes: [],
      samples: [],
    });
    expect(migrate(text).mixed).toEqual([]);
  });

  it.each([
    "'(a | b) & c'",
    "'a & b & !c'",
    "'a | b, c ^ d'",
    `'a & :is(.b, .c) & [title="a | b"]'`,
    "'@media(w < 600px, print) & a'",
    '[`size=${size} & a`]',
  ])('stay as they are: %s', (key) => {
    const { text, mixed, notes } = migrate(inKey(key));
    expect({ text, mixed, notes }).toEqual({
      text: inKey(key),
      mixed: [],
      notes: [],
    });
  });

  it.each([
    ['an alias in styles', `const styles = { '@x': 'a | b & c' };`],
    ['an alias', `configure({ states: { '@x': on ? 'a | b & c' : '' } });`],
    ['a map with a default', `const a = { '': '1x', 'a | b & c': '2x' };`],
    [
      'a constant that is a key',
      `const ANY = 'a, b & c'; const a = { '': '1x', [ANY]: '2x' };`,
    ],
    ['the end of a sum', `const styles = { fill: { ['a' + ' | b & c']: 1 } };`],
  ])('get parentheses in %s', (_name, code) => {
    const { text, mixed, notes } = migrate(code);
    expect(text).toMatch(/'\(a(' \+ ')?[ ,|]+b\) & c'/);
    expect({ mixed, notes }).toEqual({ mixed: [1], notes: [] });
  });

  it('get each parenthesis once in a sum', () => {
    const { text, mixed } = migrate(inKey("['!' + ':hover | a & @dark']"));
    expect(text).toBe(inKey("['(!' + ':hover | a) & @dark']"));
    expect(mixed).toEqual([1]);
  });

  it('knows what the constants in a key stand for', () => {
    const code = (either: string) => `const ANY = ':hover | :focus';
const BOTH = 'a & b';
const styles = { fill: { [\`${either} & c\`]: 1, [\`\${BOTH} & c\`]: 2 } };`;
    const { text, mixed, notes } = migrate(code('${ANY}'));
    expect({ text, mixed, notes }).toEqual({
      text: code('(${ANY})'),
      mixed: [3],
      notes: [],
    });
  });

  it('knows the constants of other files', () => {
    const states = readStateNames([
      `export const ANY = 'a | b';`,
      `export const STATES = { both: 'a & b', any: 'a, b' };`,
    ]);
    const code = (...parts: string[]) =>
      `import { ANY as SOME, STATES } from './states';\n${parts
        .map((part) => inKey(`[\`${part} & c\`]`))
        .join('\n')}`;
    const { text, notes } = migrate(
      code('${SOME}', '${STATES.any}', '${STATES.both}'),
      { states },
    );
    expect(text).toBe(code('(${SOME})', '(${STATES.any})', '${STATES.both}'));
    expect(notes).toEqual([]);
  });

  it('looks at every value that a name has', () => {
    const key = inKey('[`${state} & c`]');
    const inFunctions = (...values: string[]) =>
      values
        .map((value, i) => `const f${i} = () => { ${value}; ${key} };`)
        .join('\n');
    const isEither = migrate(
      inFunctions(`const state = 'a'`, `const state = 'a | b'`),
    );
    expect(isEither).toMatchObject({ mixed: [1, 2], notes: [] });

    for (const unknown of ['let state', 'state = get()', 'state += rest']) {
      const { mixed, notes } = migrate(
        inFunctions(`const state = 'a | b'`, unknown),
      );
      expect({ mixed, notes }).toEqual({
        mixed: [],
        notes: ['1 joinedState', '2 joinedState'],
      });
    }
    for (const isIn of ['(state)', '({ state })', '({ is: state = 0 })']) {
      const code = `const state = 'a'; const f = ${isIn} => { ${key} };`;
      expect(migrate(code).notes).toEqual(['1 joinedState']);
    }
  });

  it('does not take the constant of another file for a name of this one', () => {
    const states = readStateNames([
      `const a = { open: 'Open', close: 'b' };`,
      `const b = { close: ['a', 'b'].join(' | ') };`,
    ]);
    const code = `import { close } from './b';\n${inKey('[`${props.open} & c`]')}\n${inKey('[`${close} & c`]')}`;
    expect(migrate(code, { states })).toMatchObject({
      text: code,
      notes: ['2 joinedState', '3 joinedState'],
    });
  });

  it.each([
    ['a part that it does not know', inKey('[`${state} & c`]'), 'joinedState'],
    ['two of them', inKey('[`${a}${b} & c`]'), 'joinedState'],
    ['a list', `const a = states.join(' & ');`, 'joinedState'],
    ['a list in a key', inKey("[states.join('&')]"), 'joinedState'],
    ['a list with a |', inKey("[states.join(' | ')]"), 'splitState'],
    [
      'a list in a constant that is a key',
      `const any = states.join(); const styles = { fill: { [any]: 2 } };`,
      'splitState',
    ],
    ['an addition', `if (isOpen) key += ' & open';`, 'joinedState'],
    ['one of a template', 'key += ` & ${state}`;', 'joinedState'],
    ['one of a sum', `key += ' & ' + state;`, 'joinedState'],
    [
      'one with a |',
      `const styles = { fill: { [key]: 1 } };\nkey += ' | open';`,
      'splitState',
    ],
    [
      'an optional end',
      inKey("[`a | b${isOpen ? ' & open' : ''}`]"),
      'splitState',
    ],
    [
      'an optional start',
      `const DARK = '@dark & ';\n${inKey('[`${DARK}a | b`]')}`,
      'splitState',
    ],
    [
      'an end that a condition sets',
      `let end = ''; if (isOpen) end = ' & open';\n${inKey('[`a | b${end}`]')}`,
      'splitState',
    ],
    [
      'an end from a table',
      `const ENDS = { open: ' & open' };\n${inKey('[`a | b${ENDS.open}`]')}`,
      'splitState',
    ],
    [
      'a part before a state',
      inKey("[`${isDark ? '' : '!'}@dark | a & b`]"),
      'joinedState',
    ],
    [
      'an optional middle',
      inKey("[`a${isOpen ? ' | open' : ''} & c`]"),
      'joinedState',
    ],
    [
      'an end in a helper',
      "f = () => `a | b${c ? ' & c' : ''}`;",
      'splitState',
    ],
    ['a key of a helper', 'f = (a) => ({ [`${a} | open`]: 1 });', 'splitState'],
    [
      'a list of names in a call',
      `const styles = { fill: map([['A, b & c', 1]]) };`,
      'mixedState',
    ],
    [
      'a list of states',
      `const a = ['open, active & big', 'b'];`,
      'mixedState',
    ],
    ['one in an enum', `enum A { Any = 'open, active & big' }`, 'mixedState'],
    ['a parameter', `f = (a = 'open, active & big') => a;`, 'mixedState'],
    [
      'a map that only has the name of a style',
      `const a = { b: { fill: { 'A, b & c': 'red' } } };`,
      'mixedState',
    ],
    [
      'a value that a spread can replace',
      `const a = { state: 'b' }; const c = { ...a, ...props };\n${inKey('[`${c.state} & d`]')}`,
      'joinedState',
    ],
    [
      'what is only named as an alias',
      `a = { '@x': 'a, b & c' };`,
      'mixedState',
    ],
    ['a state in a constant', `const A = '@dark, b & c';`, 'mixedState'],
    ['a state in a condition', `a(b ? ':hover | b & c' : '');`, 'mixedState'],
    [
      'a part outside of a string',
      `const ANY = 'a | b';\n${inKey("[ANY + ' & c']")}`,
      'joinedState',
    ],
    ['an escape', inKey(String.raw`'a |\u0020b & c'`), 'mixedState'],
    [
      'a part that Tasty 3 took apart',
      `const BOTH = 'a & b';\n${inKey('[`${BOTH} | c`]')}`,
      'splitState',
    ],
    [
      'a part that Tasty 3 can have taken apart',
      inKey('[`${state} | c`]'),
      'splitState',
    ],
    ['one in another template', inKey('[`${`${state} | c`}`]'), 'splitState'],
  ])('reports %s', (_name, code, kind) => {
    const { text, mixed, notes } = migrate(code);
    expect({ text, mixed }).toEqual({ text: code, mixed: [] });
    expect(notes).toEqual([`${code.split('\n').length} ${kind}`]);
  });

  it.each([
    ['a label', `const label = 'Docs, plans & pricing';`],
    ['a URL', 'const url = `/list?sort=a,b&page=${page}`;'],
    ['a query', `const query = 'sort=a|b&dir=asc';`],
    ['a selector', `const css = '&:hover, &:focus';`],
    ['a greeting', `const hello = 'Hello, '; const text = hello + name;`],
    ['a row', `const head = 'id,name'; const text = \`\${head}\${rows}\`;`],
    ['an address', `const api = '/list?a=1&page='; get(api + page);`],
    ['an entity', `const empty = '&nbsp;'; html = empty + html;`],
    ['numbers', `const { right } = box.of('a'); const x = right + 9;`],
    ['a title', `const title = 'Docs | Plans & pricing';`],
    ['a map of selectors', `const a = { '.a & b, .c & b': { color: 'red' } };`],
    [
      'a selector in styles',
      `const styles = { fill: '#a', '.a, .b & c': { fill: '#b' } };`,
    ],
    [
      'a map of texts',
      `const a = { '': { lang: 'de' }, 'Terms, privacy & more': ['AGB'] };`,
    ],
    ['the parts of a name', inKey('[`size=${size} | card-${name}`]')],
    [
      'a part that is a number',
      `const SIZES = { big: 10 };\n${inKey('[`size=${SIZES.big} & a`]')}`,
    ],
    ['the parts of a query', inKey("[`@media(w < ${isBig ? '1, 2' : 1})`]")],
    ['code', `const isOpen = (a || b) && c; const bits = a | (b & c);`],
  ])('says nothing about %s', (_name, code) => {
    const { text, mixed, notes } = migrate(code);
    expect({ text, mixed, notes }).toEqual({
      text: code,
      mixed: [],
      notes: [],
    });
  });

  it('lists the keys in a file that it does not read', () => {
    const key = `{ 'a | b & c': 1 }`;
    const text = `<Card :fill="${key}" />\n<p>'a | b & c'</p>\n<Card :map="{ '(a | b) & c': 1, 'Terms & more': 2 }" />\n`;
    for (const path of ['Card.vue', 'Card.svelte', 'card.mdx']) {
      expect(migrate(text, { path })).toMatchObject({ text, unread: [1] });
    }
    expect(
      migrate(`{ "fill": { "a, b & c": 1 } }`, { path: 'a.json' }),
    ).toMatchObject({ unread: [1] });
  });

  it('does not change the keys of a translation', () => {
    const code = `const a = { '': 'x', 'Terms, conditions & privacy': 'AGB' };`;
    const { text, mixed } = migrate(code);
    expect(text).toContain("'Terms, conditions & privacy'");
    expect(mixed).toEqual([]);
  });

  it('reads a minified file, where a few names stand for everything', () => {
    const names = 'abcdefgh'.split('');
    const code = names
      .flatMap((a) => names.map((b) => `${a}=x?${b}:${a}+${b};`))
      .join('')
      .repeat(20);
    expect(migrate(`${inKey("'a | b & c'")}\n${code}`).mixed).toEqual([1]);
  });

  it('reads a map with a lot of keys', () => {
    const keys = Array.from({ length: 10_000 }, (_, i) => `'Tea ${i} & co': 1`);
    expect(migrate(`const a = { ${keys.join()} };`).notes).toEqual([]);
  });

  it('reads a generated file with a lot of data', () => {
    const code = `const bytes = [${'1,'.repeat(200_000)}];
const text = '${'0a1b'.repeat(100_000)}', list = '${'1.5,2;'.repeat(50_000)}';
${inKey("'a | b & c'")}`;
    expect(migrate(code).mixed).toEqual([3]);
  });

  it('changes nothing in a package without Tasty', () => {
    const code = `const styles = { '@x': 'a | b & c' };`;
    expect(migrate(code, { inTasty: false }).text).toBe(code);
  });
});

describe('what Tasty 4 does not read', () => {
  it.each([
    ['a fill of two colors', `const a = { fill: '#a #b.5' };`, 'twoColorFill'],
    [
      'one in a state',
      `const styles = { fill: { hovered: \`#a, #b\` } };`,
      'twoColorFill',
    ],
    ['one in a prop', `<A fill={a ? '#a #b' : '#a'} />;`, 'twoColorFill'],
    [
      'two colors of a background',
      `const a = { backgroundColor: '#a 4%, #b' };`,
      'twoColorFill',
    ],
    [
      'keyframes of texts, once',
      `const a = { from: 'opacity: 0', to: 'opacity: 1' };`,
      'keyframesString',
    ],
    [
      'a CSS name of a property',
      `const a = { '@property': { '--size': { syntax: '<length>' } } };`,
      'propertyName --size is $size',
    ],
    [
      'one of a color',
      `configure({ properties: { '--brand-color': {} } });`,
      'propertyName --brand-color is #brand',
    ],
    ['one in a call', `useProperty('--size');`, 'propertyName --size is $size'],
    [
      'a name without a prefix',
      `useProperty('box-size');`,
      'propertyName box-size is $box-size',
    ],
    [
      'one of a color',
      `isPropertyDefined('text-color');`,
      'propertyName text-color is #text',
    ],
    [
      'one in styles',
      `const a = { '@property': { size: {}, $gap: {} } };`,
      'propertyName size is $size',
    ],
    [
      'one in configure()',
      `configure({ properties: { size: {} } });`,
      'propertyName size is $size',
    ],
    [
      'one in a variable',
      `export const properties = { '--size': {} };`,
      'propertyName --size is $size',
    ],
    [
      'a list as a handler',
      `configure({ handlers: { a: [['a', 'b'], fn] } });`,
      'handlerTuple',
    ],
    ['one in a variable', `const handlers = { a: ['a', fn] };`, 'handlerTuple'],
    [
      'a handler for the group of backgrounds',
      `const handlers = { a: defineHandler(['image', 'backgroundSize'], fn) };`,
      'backgroundHandler',
    ],
    [
      'one with the names of the built-in handler',
      `configure({ handlers: { fill: defineHandler(styleHandlers.fill.handles, fn) } });`,
      'backgroundHandler',
    ],
    [
      'a function for one of them',
      `const plugin = { handlers: { fill({ fill }) {} } };`,
      'backgroundHandler',
    ],
    [
      'background next to its longhands',
      `const styles = { Icon: { background: '#a', backgroundSize: '1x' } };`,
      'backgroundStyles background, backgroundSize',
    ],
    [
      'capitals in an address',
      `const styles = { image: { hovered: 'url(/img/Hero.PNG)' } };`,
      'urlCase',
    ],
    [
      'capitals in an address of a template',
      'const styles = { mask: `url(#Mask-${id})` };',
      'urlCase',
    ],
    [
      'a number in lineHeight',
      `const styles = { Title: { lineHeight: 20 } };`,
      'lineHeight',
    ],
    [
      'one in a state',
      `const styles = { lineHeight: { _: '20px', hovered: 1.5 } };`,
      'lineHeight',
    ],
    [
      'colorSpace',
      `configure({ colorSpace: 'oklch' });`,
      'removedOption colorSpace: remove it, it did nothing',
    ],
    [
      'labelable',
      `filterBaseProps(props, { labelable: true });`,
      'removedOption labelable: remove it, it did nothing',
    ],
    [
      'stableStyles',
      `computeStyles(styles, { stableStyles: true });`,
      'removedOption stableStyles: remove it, it only saved time',
    ],
    [
      'ssrCollector',
      `computeStyles(styles, { ssrCollector });`,
      'removedOption ssrCollector: use runWithCollector(collector, () => computeStyles(styles)) from @tastyle/react/ssr',
    ],
    [
      'devMode in an object that it cannot change',
      `configure({ ...(isDev && { devMode: true }) });`,
      'removedOption devMode: remove it, it only counted for tastyDebug',
    ],
    [
      'devMode with a comment, which can be about the next option',
      `configure({ devMode: true, /* the brand */ tokens });`,
      'removedOption devMode: remove it, it only counted for tastyDebug',
    ],
  ])('reports %s', (_name, code, note) => {
    const imports = `import { computeStyles, configure, filterBaseProps, isPropertyDefined, useProperty } from '@tenphi/tasty';\n`;
    expect(migrate(imports + code).notes).toEqual([`2 ${note}`]);
    expect(migrate(imports + code, { inTasty: false }).notes).toEqual([]);
  });

  it.each([
    `import { withTastyZero } from '@tenphi/tasty/zero/next';`,
    `const { withTastyZero } = require('@tenphi/tasty/zero/next');`,
  ])('reports the CSS of tastyStatic() in Next.js: %s', (code) => {
    expect(migrate(code).notes).toEqual(['1 nextStatic']);
  });

  it.each([
    [
      `export const keyframes = { spin: { to: 'rotate: 1turn' } };`,
      'keyframesString',
    ],
    [`export const cardStyles = { lineHeight: 20 };`, 'lineHeight'],
    [
      `export const styles = { Row: { overflowX: 'auto', overflow: 'clip' } };`,
      'otherWinner overflowX over overflow',
    ],
    [
      `export const presets = { Normal: { fontSize: 16, lineHeight: 1.5 } };`,
      'presetName',
    ],
    [
      `import { Card } from '@acme/ui'; <Card lineHeight={20} />;`,
      'lineHeight',
    ],
  ])('reads files that do not import Tasty: %s', (code, note) => {
    expect(migrate(code).notes).toEqual([`1 ${note}`]);
  });

  it('changes styles in files that do not import Tasty', () => {
    expect(
      converted(`export const cardStyles = { width: { hovered: undefined } };`),
    ).toBe(`export const cardStyles = { width: { hovered: false } };`);
  });

  it('reads all styles that a component can take as a prop', () => {
    const code = (side: string, width: string) =>
      `import { Card } from '@acme/ui';\n<Card borderTop="${side}" minWidth={{ hovered: ${width} }} />;`;
    expect(migrate(code('1bw #a', 'undefined'))).toMatchObject({
      text: code('1bw #a none', 'false'),
      notes: ['2 borderSide borderTop: "1bw #a" → "1bw #a none"'],
    });
  });

  it('reports a preset only with the name of a modifier', () => {
    const presets = `{ normal: { fontSize: 16 }, 'Bold': { lineHeight: 1 }, body: { fontSize: 14 } }`;
    for (const code of [
      `configure({ presets: ${presets} });`,
      `import { generateTypographyTokens as generate } from '@tenphi/tasty'; generate(${presets});`,
    ]) {
      expect(migrate(code).notes).toEqual(['1 presetName', '1 presetName']);
    }
    const others = `const presets = { normal: { title: 'Normal' } };`;
    expect(migrate(others).notes).toEqual([]);
  });

  it.each([
    `const styles = { fill: '#a+#b.5' };`,
    `const styles = { fill: '#a + #b' };`,
    `const styles = { fill: 'color-mix(in oklab, #a, #b)' };`,
    'const styles = { fill: `#${name}-surface` };',
    `const styles = { backgroundColor: 'red !important' };`,
    `const range = { from: 'a', to: 'https://b' };`,
    `const errors = { fill: { required: 'Choose a color' } };`,
    `chart({ colorSpace: 'oklch', labelable: true });`,
    `const msw = { handlers: { auth: [http.get(url, answer)] } };`,
    `const styles = { '@property': { $size: {} } };`,
    `const schema = { properties: { size: {} } };`,
    'const { useProperty } = other; useProperty("size");',
    `const handlers = { a: defineHandler(['a', 'b'], fn) };`,
    `const handlers = { a: defineHandler(['fill'], fn, { reads }) };`,
    `const styles = { background: false, backgroundSize: '1x' };`,
    `<p style={{ background: 'red', backgroundSize: '1px' }} />;`,
    `const styles = { image: 'url(/img/hero.png)' };`,
    `const styles = { lineHeight: { _: 0, hovered: '1.5' } };`,
    `<p style={{ lineHeight: 1.5 }} />;`,
    `tasty.configure({ presets: { h1: { lineHeight: 1.5 } } });`,
    `const presets: Styles = { h1: { lineHeight: 1.5 } };`,
    `const styles = { image: 'url("data:image/png;base64,AbC")' };`,
    `const styles = { '@font-face': { A: { src: 'url(/A.woff2)' } } };`,
    `useRawCSS('.a { background: url(/A.png) }');`,
    `const text = 'url(/A.png)';`,
  ])('says nothing about %s', (code) => {
    const imports = `import { tasty, useRawCSS } from '@tenphi/tasty';\n`;
    expect(migrate(imports + code).notes).toEqual([]);
  });

  it('asks about a function for an image only next to code of Tasty', () => {
    const code = `const handlers = { image: (state, node) => node };`;
    expect(migrate(code).notes).toEqual([]);
    expect(migrate(TASTY + code).notes).toEqual(['2 backgroundHandler']);
  });

  it('takes a name that starts with an expression for right', () => {
    const imports = `import { useProperty } from '@tenphi/tasty';\n`;
    const code = 'useProperty(`${prefix}size`); useProperty(`--${name}-size`);';
    expect(migrate(imports + code).notes).toEqual([
      '2 propertyName --x-size is $x-size',
    ]);
  });

  it('reports the exports that are gone, with what to use', () => {
    const code = `import { tasty, strToRgb as rgb } from '@tenphi/tasty';
export { getGlobalRecipes } from '@tenphi/tasty/core';
import { strToRgb } from './colors';
import * as Tasty from '@tenphi/tasty';
Tasty.getGlobalPredefinedStates();
const { okhslFunction } = require('@tenphi/tasty/core');`;
    expect(migrate(code).notes).toEqual([
      '1 removedExport strToRgb: was internal and has no replacement',
      '2 removedExport getGlobalRecipes: read inspectConfig().recipes, which is {} where this was null',
      '5 removedExport getGlobalPredefinedStates: read inspectConfig().states',
      '6 removedExport okhslFunction: use configure({ plugins: [okhslPlugin()] })',
    ]);
  });

  it('reports the class of an injector, but not its type', () => {
    const code = `import { StyleInjector } from '@tenphi/tasty';
let injector: StyleInjector;
injector = new StyleInjector({});`;
    expect(migrate(code).notes).toEqual([
      '3 removedExport new StyleInjector(): use createInjector()',
    ]);
  });

  it.each([
    [`configure({ devMode: true, tokens });`, `configure({ tokens });`],
    [
      `configure({\n  tokens,\n  devMode: isDev,\n});`,
      `configure({\n  tokens,\n});`,
    ],
    [`configure({ devMode } as TastyConfig);`, `configure({} as TastyConfig);`],
    [`configure({\n  devMode: true,\n});`, `configure({});`],
    [`createInjector({ gc, devMode: false });`, `createInjector({ gc });`],
  ])('removes devMode: %s', (before, after) => {
    const imports = (name: string) =>
      `import { configure, createInjector } from '${name}';\n`;
    expect(converted(imports('@tenphi/tasty') + before)).toBe(
      imports('@tastyle/react') + after,
    );
  });

  it.each([
    [
      `import { configure } from '@tenphi/tasty/zero';`,
      `import { configure } from '@tastyle/compiler/zero';`,
    ],
    [
      `import { configure } from './chart';`,
      `import { configure } from './chart';`,
    ],
  ])('keeps the devMode of others: %s', (before, after) => {
    const code = `\nconfigure({ devMode: true });`;
    expect(converted(before + code)).toBe(after + code);
  });

  it.each([
    [
      'with its import',
      `import { tastyDebug } from '@tenphi/tasty';
import { App } from './App';

tastyDebug.install();
render(<App />);`,
      `import { App } from './App';

render(<App />);`,
    ],
    [
      'and keeps the other imports',
      `import { configure, tastyDebug } from '@tenphi/tasty';
configure({ tokens });
tastyDebug.install();
`,
      `import { configure } from '@tastyle/react';
configure({ tokens });
`,
    ],
    [
      'under another name',
      `import {
  configure,
  tastyDebug as debug,
} from '@tenphi/tasty';
debug.install();`,
      `import {
  configure,
} from '@tastyle/react';
`,
    ],
  ])('removes tastyDebug.install() %s', (_name, before, after) => {
    expect(converted(before)).toBe(after);
  });

  it.each([
    ['another method', `tastyDebug.install();\ntastyDebug.css('all');`],
    ['a call in a block', `if (isDev) {\n  tastyDebug.install();\n}`],
    ['a comment on it', `// For the console\ntastyDebug.install();\nrender();`],
    [
      'a comment after it',
      `tastyDebug.install(); // for the console\nrender();`,
    ],
    [
      'a statement below that starts with (',
      `run()\ntastyDebug.install();\n// Again\n(run)();`,
    ],
    ['no call', `export { tastyDebug };`],
    ['nothing else in the file', `tastyDebug.install();`],
  ])('reports tastyDebug with %s', (_name, code) => {
    const { text, notes } = migrate(
      `import { tastyDebug } from '@tenphi/tasty';\n${code}`,
    );
    expect(text).toBe(`import { tastyDebug } from '@tastyle/react';\n${code}`);
    expect(notes).toEqual([
      expect.stringMatching(
        /^1 removedExport tastyDebug: use the browser's DevTools or getCSSTextForNode/,
      ),
    ]);
  });

  it('reports what else names tastyDebug, and its types', () => {
    const code = `import type { Summary } from '@tenphi/tasty';
const { tastyDebug } = require('@tenphi/tasty');
// tastyDebug.summary() counts the rules.
page.evaluate(() => window.tastyDebug.css('active'));
import('@tenphi/tasty').then(({ tastyDebug }) => tastyDebug.install());`;
    const { notes, samples } = migrate(code);
    expect(notes).toEqual([
      '1 removedExport Summary: was a type of tastyDebug and has no replacement',
      expect.stringMatching(/^2 removedExport tastyDebug: use /),
      expect.stringMatching(/^4 removedExport tastyDebug: use /),
      expect.stringMatching(/^5 removedExport tastyDebug: use /),
    ]);
    expect(samples).toEqual([3]);
  });

  it('reports mergeStyles only from the entry that lost it', () => {
    const code = `import { mergeStyles } from '@tenphi/tasty';
import { mergeStyles as merge, tastyStatic } from '@tenphi/tasty/static';`;
    expect(migrate(code).notes).toEqual([
      '2 removedExport mergeStyles: use tastyStatic(base, styles)',
    ]);
  });
});

describe('tasty.config', () => {
  it.each([
    [
      'tasty.config.ts',
      `export default { requires: '^1.20.0', funcs: ['a'] };`,
    ],
    ['ui/tasty.config.json', `{ "requires": "^1.20.0", "funcs": ["a"] }`],
    ['tasty.config.mjs', `const funcs = []; export default { funcs };`],
  ])('is updated in %s', (path, code) => {
    expect(converted(code, { path })).toBe(
      code
        .replace('^1.20.0', '>=4.0.0')
        .replace(/funcs(?=['"]?:)/, 'functions')
        .replace('{ funcs }', '{ functions: funcs }'),
    );
  });

  it.each(['~1.28', '1.x', '>=1.20 <2', '1.20.0 - 2', '^1 || ^2'])(
    'lets the linter run with requires: %s',
    (range) => {
      expect(
        converted(`export default { requires: '${range}' };`, {
          path: 'tasty.config.ts',
        }),
      ).toBe(`export default { requires: '>=4.0.0' };`);
    },
  );

  it.each(['>=1.20.0', '> 1', '*', '^1.20.0 || >=2.0.0'])(
    'keeps requires: %s',
    (range) => {
      const code = `export default { requires: '${range}' };`;
      expect(converted(code, { path: 'tasty.config.ts' })).toBe(code);
    },
  );

  it('reports what it cannot change', () => {
    const code = `export default {
  requires: RANGE,
  funcs: ['a'],
  functions: ['b'],
};`;
    expect(migrate(code, { path: 'tasty.config.ts' })).toMatchObject({
      text: code,
      notes: ['2 requires', '3 funcs'],
    });
  });

  it('can extend a file with another name, which its type tells', () => {
    const code = `export default { requires: '^1.20.0' }`;
    const base = `${code} satisfies TastyValidationConfig;`;
    const path = 'config/base.ts';
    expect(converted(code, { path })).toBe(code);
    expect(converted(base, { path })).toBe(base.replace('^1.20', '>=4.0'));
  });
});

describe('names of the packages', () => {
  it('renames imports, mocks, types and settings', () => {
    expect(
      converted(`import '@tenphi/tasty/ssr/astro-client';
import { tastyStatic } from "@tenphi/tasty/static";
const core = await import('@tenphi/tasty/core');
vi.mock('@tenphi/tasty', load);
declare module '@tenphi/tasty' {}
/** Styles of \`@tenphi/tasty\`. */`),
    ).toBe(`import '@tastyle/astro/client';
import { tastyStatic } from "@tastyle/compiler/static";
const core = await import('@tastyle/core');
vi.mock('@tastyle/react', load);
declare module '@tastyle/react' {}
/** Styles of \`@tastyle/react\`. */`);
  });

  it('leaves a path that was no entry', () => {
    const code = `import '@tenphi/tasty/dist/index.js';`;
    expect(converted(code)).toBe(code);
  });

  it('leaves the prefix of the lint rules', () => {
    const code = `import plugin from '@tenphi/eslint-plugin-tasty';
export default [{ plugins: { '@tenphi/tasty': plugin } }];`;
    expect(converted(code, { path: 'eslint.config.js' })).toBe(
      code.replace('@tenphi/eslint-plugin-tasty', '@tastyle/eslint-plugin'),
    );
  });

  // Without a name for the plugin, Oxlint makes the prefix from its package.
  it('renames the rules of an Oxlint config that gives the plugin no name', () => {
    const rules = `"rules": { "@tenphi/tasty/known-property": "error" }`;
    const plugin = `"@tenphi/eslint-plugin-tasty"`;
    const path = '.oxlintrc.json';
    expect(
      converted(`{ "jsPlugins": ["eslint-plugin-a", ${plugin}], ${rules} }`, {
        path,
      }),
    ).toBe(
      `{ "jsPlugins": ["eslint-plugin-a", "@tastyle/eslint-plugin"], "rules": { "@tastyle/known-property": "error" } }`,
    );
    const named = `{ "jsPlugins": [{ "name": "@tenphi/tasty", "specifier": ${plugin} }], ${rules} }`;
    expect(converted(named, { path })).toBe(
      named.replace(plugin, '"@tastyle/eslint-plugin"'),
    );
  });

  it('gives the trust in the tools to the package that has them', () => {
    expect(
      converted('{ "trust": { "@tenphi/tasty": true } }', {
        path: 'harnesspm.json',
      }),
    ).toBe('{ "trust": { "tastyle": true } }');
  });
});

describe('kinds of files', () => {
  const before = `const styles = { width: { '': 1, _: 2, a: 3 } };`;
  const after = `const styles = { width: { _: 1, __: 2, a: 3 } };`;

  it.each([
    ['CRLF', 'a.ts', (code: string) => `// a\r\n${code}\r\n`],
    ['a byte order mark', 'a.ts', (code: string) => `\uFEFF${code}`],
    ['a hashbang', 'a.mjs', (code: string) => `#!/usr/bin/env node\n${code}`],
    ['JSX in .js', 'a.js', (code: string) => `${code} <A b />;`],
    [
      'Flow',
      'a.js',
      (code: string) => `// @flow\ntype A = {| b: ?C |};\n${code}`,
    ],
    ['.mts', 'a.mts', (code: string) => `const a = <A>b; ${code}`],
    ['.cts', 'a.cts', (code: string) => `import a = require('a'); ${code}`],
    [
      'decorators',
      'a.ts',
      (code: string) => `@a export class A { @b c; }\n${code}`,
    ],
    [
      'decorators of parameters',
      'a.ts',
      (code: string) => `class A { constructor(@b c) {} }\n${code}`,
    ],
    ['Astro', 'a.astro', (code: string) => `---\n${code}\n---\n<p>{''}</p>`],
    [
      'Markdown',
      'a.md',
      (code: string) => `Text\n\n\`\`\`tsx\n${code}\n\`\`\`\n`,
    ],
    [
      'a list in Markdown',
      'a.mdx',
      (code: string) => `- Text\n\n  \`\`\`js\n  ${code}\n  \`\`\`\n`,
    ],
  ])('reads %s', (_name, path, file) => {
    expect(converted(file(before), { path })).toBe(file(after));
  });

  it('reads a part of a styles object in a guide', () => {
    const guide = (key: string) =>
      `\`\`\`tsx\nfill: { ${key}: '#surface', hovered: '#text' },\n\`\`\`\n`;
    expect(converted(guide("''"), { path: 'a.md' })).toBe(guide('_'));
  });

  it.each([
    ['a.vue', `<b class="" :id="a" />\n<script>${before}</script>`],
    ['a.svelte', `<script>\n${before}</script>`],
    ['a.ts', `const =\n${before}`],
    ['a.mdx', `# A\n<A width={{ '': 1, _: 2 }} />`],
    ['a.astro', `---\n---<A width={{ '': 1, _: 2 }} />`],
    ['a.json', `{ "a": "{ '': 1 }",\n"$gap": { "": "1x", "_": 0 } }`],
    ['a.hbs', `const {{a}} =\ntasty({ styles: { gap: { '': 1, _: 2 } } });`],
    [
      'a.mdc',
      `\`\`\`tsx\ntasty({ styles: { gap: { '': 1, _: 2 } } });\n\`\`\``,
    ],
  ])('says where it could not read %s', (path, text) => {
    expect(migrate(text, { path })).toMatchObject({ text, unread: [2, 2] });
  });

  it('tells a sample in a guide from its code', () => {
    const guide = `Write \`{ '': '1x' }\`.

\`\`\`sh
tasty styles '{"padding":{"":"1x"}}'
\`\`\``;
    expect(migrate(guide, { path: 'a.mdx' })).toMatchObject({
      samples: [1, 4],
      unread: [],
    });
  });

  it('reads code that is nested very deep', () => {
    const chain = `'a' + `.repeat(9000);
    expect(converted(`${before} ${chain} 'a';`)).toBe(`${after} ${chain} 'a';`);
  });

  it('renames the packages in a file it cannot read', () => {
    expect(
      converted(`<script>import '@tenphi/tasty';</script>`, { path: 'a.vue' }),
    ).toBe(`<script>import '@tastyle/react';</script>`);
  });
});

/** Every style that Tasty 3 was recorded with, written as code. */
describe('recorded styles', () => {
  const KEYS = new Map([
    ['', '_'],
    ['_', '__'],
    ['alpha & beta | gamma', 'alpha & (beta | gamma)'],
    [
      '@selected & @unknown | @unknown & @other',
      '@selected & (@unknown | @unknown) & @other',
    ],
  ]);

  /**
   * Renames the keys in the data, which is what the command does in code. Not
   * at the top: a styles object has no states there, only a mistake has.
   */
  function rename(value: unknown, isTop = true): unknown {
    if (Array.isArray(value)) return value.map((item) => rename(item));
    if (value === null || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        (!isTop && KEYS.get(key)) || key,
        rename(item, false),
      ]),
    );
  }

  // Thousands of styles in one file: more than 5 seconds on a busy computer.
  it.each(corpora)('%s', { timeout: 30_000 }, (name) => {
    const { styles } = JSON.parse(readFileSync(join(CORPUS, name), 'utf8'));
    const wrong: unknown[] = [];
    for (const item of styles) {
      const code = `useStyles(${JSON.stringify(item, null, 2)})`;
      const {
        text,
        styles: changes,
        notes,
      } = migrate(`import { useStyles } from '@tenphi/tasty';\n${code}`);
      // This is about the keys. A change of a value has tests of its own, and
      // so does the one style whose floor keeps its key.
      if (changes > 0 || notes.includes('5 hideFloor')) continue;
      const result = new Function(
        'useStyles',
        text.split('\n').slice(1).join('\n').replace(/^/, 'return '),
      )((value: unknown) => value);
      if (JSON.stringify(result) !== JSON.stringify(rename(item))) {
        wrong.push(item);
      }
    }
    expect(wrong).toEqual([]);
  });
});

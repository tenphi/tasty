import { Linter } from 'eslint';
import parser from '@typescript-eslint/parser';
import { resolve } from 'node:path';
import { renderStyles } from '@tastyle/react';
import plugin from './index.js';

const filename = resolve('test/fixtures/style-values/component.tsx');
const factory = `import { tasty } from '@tastyle/react';\n`;
const linter = new Linter();

function lint(code: string, rule: string, file = filename) {
  return linter.verify(
    code,
    [
      {
        files: ['**/*.tsx'],
        languageOptions: {
          parser,
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
        plugins: { tasty: plugin },
        rules: { [`tasty/${rule}`]: 'error' },
      },
    ],
    { filename: file },
  );
}

const cases = [
  ['no-raw-color-values', 'fill', 'red', 'rawNamedColor'],
  ['valid-color-token', 'fill', '#missing-color', 'unknownToken'],
  ['valid-custom-property', 'gap', '$missing-gap', 'unknownProperty'],
  ['valid-custom-unit', 'gap', '2unknownunit', 'unknownUnit'],
  ['valid-value', 'padding', '1x sideways', 'tastyWarning'],
  ['valid-directional-modifier', 'padding', '1x 2x top', 'tastyWarning'],
  ['valid-radius-shape', 'radius', 'square', 'tastyWarning'],
  ['valid-preset', 'preset', 'missing-preset', 'unknownPreset'],
  ['valid-recipe', 'recipe', 'missing-recipe', 'unknownRecipe'],
  ['consistent-token-usage', 'gap', '17px', 'rawPixelValue'],
  ['no-raw-motion-duration', 'animationDuration', '200ms', 'rawMotionDuration'],
  [
    'no-raw-transition-duration',
    'transition',
    'fill 200ms',
    'rawTransitionDuration',
  ],
  ['valid-transition', 'transition', 'missing-property', 'unknownTransition'],
  ['no-important', 'fill', '#surface !important', 'noImportant'],
  ['prefer-auto-calc', 'width', 'calc(100% - 1x)', 'preferAutoCalc'],
  [
    'prefer-custom-property-syntax',
    'gap',
    'var(--gap)',
    'preferCustomPropertySyntax',
  ],
] as const;

for (const [rule, property, value, messageId] of cases) {
  describe(rule, () => {
    const definition = `${property}: '${value}'`;
    const forms = {
      'factory style': factory + `tasty({ styles: { ${definition} } });`,
      'typed sub-element': `const s: Styles = { Outer: { Inner: { ${definition} } } };`,
      'JSX styles sub-element': `<Box styles={{ Outer: { Inner: { ${definition} } } }} />;`,
      'wrapped custom Styles prop': `<Box innerStyles={({ Outer: { ${definition} } } as Styles)!} />;`,
      'JSX literal':
        factory +
        `const Box = tasty({ styleProps: ['${property}'] }); <Box ${property}="${value}" />;`,
      'JSX expression':
        factory +
        `const Box = tasty({ styleProps: ['${property}'] }); <Box ${property}={'${value}' as const} />;`,
      'JSX template':
        factory +
        `const Box = tasty({ styleProps: ['${property}'] }); <Box ${property}={\`${value}\`} />;`,
      'JSX state map':
        factory +
        `const Box = tasty({ styleProps: ['${property}'] }); <Box ${property}={{ _: '${value}' }} />;`,
      'JSX conditional':
        factory +
        `const Box = tasty({ styleProps: ['${property}'] }); <Box ${property}={active ? '${value}' : undefined} />;`,
      'JSX logical':
        factory +
        `const Box = tasty({ styleProps: ['${property}'] }); <Box ${property}={active && '${value}'} />;`,
      'imported component': `import { Box } from '@my/ds'; <Box ${property}="${value}" />;`,
      'namespace component': `import * as UI from '@my/ds'; <UI.Box ${property}="${value}" />;`,
      'custom factory': `import { component } from '@my/ds'; const Box = component({}); <Box ${property}="${value}" />;`,
    };
    for (const [name, code] of Object.entries(forms)) {
      it(`checks ${name} exactly once`, () => {
        expect(lint(code, rule).map((message) => message.messageId)).toEqual([
          messageId,
        ]);
      });
    }
    it('leaves the value that a state takes from the base', () => {
      const states = `${property}: { hovered: '${value}', pressed: '@inherit' }`;
      const code = `const New = tasty(Base, { styles: { ${states} } });`;

      expect(
        lint(factory + code, rule).map((message) => message.messageId),
      ).toEqual([messageId]);
    });
    const native = `
        <svg ${property}="${value}" />;
        <div ${property}="${value}" />;`;
    // no-raw-color-values also checks color attributes of native elements
    // (its own tests cover them); every other rule leaves native tags alone.
    const readsNative = rule === 'no-raw-color-values';
    if (readsNative) {
      it('reports native color attributes with the attribute message', () => {
        expect(lint(native, rule).map((message) => message.messageId)).toEqual([
          'rawAttributeColor',
          'rawAttributeColor',
        ]);
      });
    }
    it('ignores DOM, inline CSS, unrelated attributes and opaque expressions', () => {
      expect(
        lint(
          `${readsNative ? '' : native}
        <Box style={{ ${definition} }} unrelated="${value}" />;
        <Box ${property}={dynamicValue} />;
        <Box ${property}={getValue('${value}')} />;
        <Box ${property}={\`prefix \${dynamicValue}\`} />;
        const unrelated = { ${definition} };
        const styles: CSSProperties = { ${definition} };
      `,
          rule,
        ),
      ).toEqual([]);
    });
  });
}

it('validates bare, wrapped and state-map booleans', () => {
  expect(
    lint(
      `<Box fill />; <Box fill={true as const} />;
    <Box fill={{ hovered: true }} />;`,
      'valid-boolean-property',
    ).map((message) => message.messageId),
  ).toEqual(Array(3).fill('invalidBooleanTrue'));
  expect(
    lint(
      `<Box padding />; <Box fill={false} />; <svg fill />;`,
      'valid-boolean-property',
    ),
  ).toEqual([]);
});

it('leaves props named after at-rule descriptors to the component', () => {
  // `prefix`, `suffix` and `src` are descriptors, not properties, so a component
  // taking them (a currency input's `prefix="$"`) is not handed a style value.
  const code = `<NumberInput prefix="$" suffix="$ " />; <Image src="$ " />;`;
  for (const rule of [
    'valid-value',
    'valid-custom-property',
    'valid-color-token',
  ]) {
    expect(lint(code, rule)).toEqual([]);
  }
});

it('leaves the props of components from other packages to the component', () => {
  // `contain` and `overflow` are the component's own props here, not styles.
  const code = `import { FocusScope } from 'react-aria';
    import * as Aria from 'react-aria-components';
    import Grid from 'some-grid';
    import { Table } from '@vendor/table/lib';
    const Scope = FocusScope;
    <FocusScope contain restoreFocus />; <Aria.FocusScope contain />;
    <Scope contain />; <Grid overflow="truncate" />; <Table overflow="truncate" />;`;
  expect(lint(code, 'valid-boolean-property')).toEqual([]);
  expect(lint(code, 'valid-value')).toEqual([]);
});

it('keeps checking components Tasty may style', () => {
  // Import sources and their subpaths, the file's own components, Tasty
  // wrappers, and relative or in-repo imports.
  const code =
    factory +
    `import { FocusScope } from 'react-aria';
    import { Box } from '@my/ds';
    import { Card } from '@my/ds/card';
    import { Table } from './Table';
    import { List } from '@/components/List';
    const Local = (props) => null;
    const Wrapped = tasty(FocusScope, {});
    <Box overflow="truncate" />; <Card overflow="truncate" />;
    <Table overflow="truncate" />; <List overflow="truncate" />;
    <Local overflow="truncate" />; <Wrapped overflow="truncate" />;
    <Unresolved overflow="truncate" />;`;
  expect(lint(code, 'valid-value')).toHaveLength(7);
  // A package listed in `ownedSources` is the project's own.
  expect(
    lint(
      `import { Table } from '@my-org/table'; <Table overflow="truncate" />;
      import { FocusScope } from 'react-aria'; <FocusScope overflow="truncate" />;`,
      'valid-value',
      resolve('test/fixtures/owned-sources/component.tsx'),
    ),
  ).toHaveLength(1);
  // A listed source, imported or owned, covers the paths below it, not above.
  expect(
    lint(
      `import { Box } from '@my/ds/components/box';
      import { Table } from '@my-org/ui/table';
      import { Root } from '@my/ds';
      <Box overflow="truncate" />; <Table overflow="truncate" />;
      <Root overflow="truncate" />;`,
      'valid-value',
      resolve('test/fixtures/third-party/component.tsx'),
    ),
  ).toHaveLength(2);
});

it('leaves the props a tasty() element passes on to its own component (#195)', () => {
  // A `tasty({ ... })` element takes its `styleProps` and Tasty's base style
  // props as styles. Every other prop goes to the DOM element or `as` component.
  const code =
    factory +
    `import { Popover as AriaPopover } from 'react-aria-components';
    const PopoverElement = tasty({ as: AriaPopover, styles: { fill: '#popover' } });
    <PopoverElement offset={4} maxHeight={280} fill="red" />;
    <AriaPopover offset={4} maxHeight={280} fill="red" />;`;
  for (const rule of [
    'consistent-token-usage',
    'no-raw-color-values',
    'valid-value',
  ]) {
    expect(lint(code, rule)).toEqual([]);
  }
  // Without `as`, or with a tag name, the prop is a DOM attribute.
  expect(
    lint(
      factory +
        `const Box = tasty({}); const Label = tasty({ as: 'label' } as const);
      const Alias = Box;
      <Box maxHeight={280} />; <Label gap="17px" />; <Alias gap="17px" />;`,
      'consistent-token-usage',
    ),
  ).toEqual([]);
});

it('checks the props a tasty() element takes as styles (#195)', () => {
  const code =
    factory +
    `import { Popover as AriaPopover } from 'react-aria-components';
    const PopoverElement = tasty({
      as: AriaPopover,
      styleProps: ['maxHeight', 'fill'] as const,
    });
    <PopoverElement maxHeight={280} fill="red" />;`;
  expect(
    lint(code, 'consistent-token-usage').map((message) => message.messageId),
  ).toEqual(['rawPixelValue']);
  expect(lint(code, 'no-raw-color-values')).toHaveLength(1);
  // Tasty's base style props and configured custom styles, without styleProps.
  expect(
    lint(
      factory +
        `import { Popover as AriaPopover } from 'react-aria-components';
      const PopoverElement = tasty({ as: AriaPopover });
      <PopoverElement transition="fill 200ms" />;`,
      'no-raw-transition-duration',
    ),
  ).toHaveLength(1);
  expect(
    lint(
      factory + `const Box = tasty({}); <Box opacity="1x sideways" />;`,
      'valid-value',
    ),
  ).toHaveLength(1);
  expect(
    lint(
      factory + `const Box = tasty({}); <Box glaze="#missing-color" />;`,
      'valid-color-token',
    ),
  ).toHaveLength(1);
});

it('reads configured base style props as styles of every tasty() element', () => {
  const code =
    factory + `const Box = tasty({}); <Box radius="17px" gap="17px" />;`;
  expect(
    lint(
      code,
      'consistent-token-usage',
      resolve('test/fixtures/base-style-props/component.tsx'),
    ),
  ).toHaveLength(1);
  expect(lint(code, 'consistent-token-usage')).toEqual([]);
});

it('keeps checking tasty() elements whose style props it cannot tell', () => {
  // An `as` that may take style props itself, a wrapped component, options it
  // cannot read, and components defined elsewhere.
  const code =
    factory +
    `import { Popover as AriaPopover } from 'react-aria-components';
    import { Button } from '@my/ds';
    import { Panel } from './Panel';
    const Local = (props) => null;
    const OverButton = tasty({ as: Button });
    const OverLocal = tasty({ as: Local });
    const Dynamic = tasty({ as: AriaPopover, styleProps: names });
    const Spread = tasty({ as: AriaPopover, ...options });
    const Wrapped = tasty(AriaPopover, {});
    <OverButton gap="17px" />; <OverLocal gap="17px" />; <Dynamic gap="17px" />;
    <Spread gap="17px" />; <Wrapped gap="17px" />; <Panel gap="17px" />;
    const Box = tasty({});
    <Box as={Button} gap="17px" />; <Box {...props} gap="17px" />;`;
  expect(lint(code, 'consistent-token-usage')).toHaveLength(8);
});

it('checks heuristic consumer props without requiring a factory in the file', () => {
  expect(
    lint(`<Box fill="red" />; <UI.Box fill="red" />;`, 'no-raw-color-values'),
  ).toHaveLength(2);
  expect(
    lint(`<Box glaze="#missing-color" />;`, 'valid-color-token'),
  ).toHaveLength(1);
});

it('recognizes a factory result that shares its name with a type', () => {
  expect(
    lint(
      factory +
        `const Box = tasty({ styleProps: ['width'] }); type Box = typeof Box;
      <Box width="calc(100% - 1x)" />;`,
      'prefer-auto-calc',
    ),
  ).toHaveLength(1);
});

it('keeps semantic rewrites off unrelated or shadowed components', () => {
  const code =
    factory +
    `const Box = tasty({});
    function render(Box) { return <Box gap="var(--gap)" width="calc(100% - 1x)" transition="fill 200ms" />; }
    const Button = (props) => null;
    <Button gap="var(--gap)" width="calc(100% - 1x)" transition="fill 200ms" />;`;
  for (const rule of [
    'prefer-auto-calc',
    'prefer-custom-property-syntax',
    'no-raw-transition-duration',
  ]) {
    expect(lint(code, rule)).toEqual([]);
  }
});

it('collects local token declarations once, including nested shared styles', () => {
  const code = `<Box fill="#local" gap="$local" />;
    const s: Styles = { Outer: { Inner: { '#local': '#fff', '$local': '17px' } } };`;
  expect(lint(code, 'valid-color-token')).toEqual([]);
  expect(lint(code, 'valid-custom-property')).toEqual([]);
});

it('accepts the normal preset modifier when the config lists presets', () => {
  const code =
    factory +
    `tasty({ styles: { preset: 'normal', Title: { preset: 'body / normal' } } });`;
  expect(lint(code, 'valid-preset')).toEqual([]);
});

it('reports raw pixels in compounds, groups, fallbacks and expressions', () => {
  for (const value of [
    '17px 19px',
    '17px top, 19px bottom',
    'calc(100% - 17px + 19px)',
    '($gap + 17px + 19px)',
    'var(--gap, 17px) 19px',
  ]) {
    expect(
      lint(`<Box padding="${value}" />;`, 'consistent-token-usage').map(
        (message) => message.messageId,
      ),
    ).toEqual(['rawPixelValue', 'rawPixelValue']);
  }
  for (const value of ['-17px', '.5px', '17.5PX', '1e2px']) {
    expect(
      lint(`<Box gap="${value}" />;`, 'consistent-token-usage'),
    ).toHaveLength(1);
  }
});

it('leaves zero, token definitions, quoted content, URLs and identifiers alone', () => {
  const code = `<Box gap="0px -0px 0.0px $size17px var(--size17px)" />;
    const s: Styles = { '$gap': '17px', '$size17px': '1x', '$red': '#surface', '#brand-red': '#fff', '#surface': '#ffffff', content: '"17px rgb(1, 2, 3) #missing $missing !important"',
      fill: 'url(17px-red-#fff-$missing.svg) #brand-red $red var(--red)' };`;
  for (const rule of [
    'consistent-token-usage',
    'no-raw-color-values',
    'valid-color-token',
    'valid-custom-property',
    'valid-custom-unit',
    'no-important',
  ]) {
    expect(lint(code, rule)).toEqual([]);
  }
});

it.each(['2X', '2q', '10PX', '1.5Rem', '3COLS'])(
  'takes the unit of %s in any case',
  (value) => {
    const code = `<Box gap="${value}" />;`;
    expect(lint(code, 'valid-custom-unit')).toEqual([]);
    expect(lint(code, 'valid-value')).toEqual([]);
  },
);

it('takes a preset that starts with a digit for a name', () => {
  expect(lint(`<Box preset="2XL" />;`, 'valid-custom-unit')).toEqual([]);
  const token = (value: string) =>
    lint(`<Box styles={{ $size: '${value}' }} />;`, 'valid-custom-unit');
  expect(token('"2XL"')).toEqual([]);
  // Tasty writes `2xl`, so the name needs quotes.
  expect(token('2XL')).toHaveLength(1);
});

it('skips CSS function names while validating their token arguments', () => {
  expect(lint(`<Box fill="$$tint(#surface)" />;`, 'valid-color-token')).toEqual(
    [],
  );
  expect(
    lint(`<Box gap="$$double($gap)" />;`, 'valid-custom-property'),
  ).toEqual([]);
  expect(
    lint(`<Box fill="$$tint(#missing-color)" />;`, 'valid-color-token'),
  ).toHaveLength(1);
  expect(
    lint(`<Box gap="$$double($missing-gap)" />;`, 'valid-custom-property'),
  ).toHaveLength(1);
  expect(
    lint(`<Box fill="#surface.$missing-opacity" />;`, 'valid-custom-property'),
  ).toHaveLength(1);
});

it('validates units inside expressions and comma-separated groups', () => {
  expect(
    lint(
      `<Box padding="min(2unknownunit, 3cols), 4unknownunit top" />;`,
      'valid-custom-unit',
    ),
  ).toHaveLength(2);
  expect(
    lint(`<Box gap="2custom2" />;`, 'valid-custom-unit')[0].message,
  ).toContain("'custom2'");
});

it('validates complete color opacity suffixes', () => {
  for (const value of [
    '#surface.',
    '#surface.-1',
    '#surface.invalid',
    '#surface.1e2',
    '#surface.5.5',
  ]) {
    expect(
      lint(`<Box fill="${value}" />;`, 'valid-color-token')[0].messageId,
    ).toBe('tastyWarning');
  }
});

it('reads any digit string as an opacity fraction', () => {
  // `.5` = `.50` = 50%, `.05` = 5%, `.100` = 10%, `.150` = 15%, `.999` = 99.9%.
  for (const value of [
    '#surface.0',
    '#surface.5',
    '#surface.05',
    '#surface.100',
    '#surface.150',
    '#surface.999',
  ]) {
    expect(lint(`<Box fill="${value}" />;`, 'valid-color-token')).toEqual([]);
  }
});

it('checks only values a logical expression can return', () => {
  expect(
    lint(`<Box fill={true && '#surface'} />;`, 'valid-boolean-property'),
  ).toEqual([]);
  expect(
    lint(`<Box fill={'red' && '#surface'} />;`, 'no-raw-color-values'),
  ).toEqual([]);
  expect(
    lint(`<Box fill={'#surface' || 'red'} />;`, 'no-raw-color-values'),
  ).toEqual([]);
  expect(
    lint(`<Box fill={'#surface' ?? 'red'} />;`, 'no-raw-color-values'),
  ).toEqual([]);
  expect(
    lint(`<Box fill={undefined ?? 'red'} />;`, 'no-raw-color-values'),
  ).toHaveLength(1);
});

it('preserves JSX quotes, surrounding syntax and other values in suggestions', () => {
  const code = `<Box padding="8px top, 17px bottom, 8px left" />;`;
  const [message] = lint(code, 'consistent-token-usage');
  const fix = message.suggestions![0].fix;
  const output =
    code.slice(0, fix.range[0]) + fix.text + code.slice(fix.range[1]);
  expect(output).toBe(`<Box padding="1x top, 17px bottom, 1x left" />;`);
  expect(
    lint(output, 'consistent-token-usage').map((message) => message.messageId),
  ).toEqual(['rawPixelValue']);
});

it('withholds suggestions when escapes or JSX entities change source offsets', () => {
  expect(
    lint(`<Box padding="8px&#32;top" />;`, 'consistent-token-usage')[0]
      .suggestions,
  ).toBeUndefined();
  expect(
    lint(
      String.raw`<Box padding={'8px\u0020top'} />;`,
      'consistent-token-usage',
    )[0].suggestions,
  ).toBeUndefined();
});

it('does not rewrite token-like text or quoted CSS-variable fallbacks', () => {
  const code =
    factory +
    `const Box = tasty({ styleProps: ['content', 'fill'] });
    <Box content={'"var(--gap) !important transparent"'} />;
    <Box fill="#brand-transparent $currentColor var(--gap, 'var(--other)')" />;`;
  expect(lint(code, 'prefer-custom-property-syntax')).toEqual([]);
  expect(lint(code, 'no-important')).toEqual([]);
});

it('suggests to remove a real important suffix and keeps quoted text', () => {
  const code = `<Box content={'"!important" !IMPORTANT'} />;`;
  const [message] = lint(code, 'no-important');
  expect(message.fix).toBeUndefined();
  const { fix } = message.suggestions![0];
  expect(
    code.slice(0, fix.range[0]) + fix.text + code.slice(fix.range[1]),
  ).toBe(`<Box content={'"!important"'} />;`);
});

it('checks numeric inputs that enhanced handlers convert to pixels', () => {
  const code = `<Box gap={17} padding={{ hovered: -17 }} inlineSize={17} />;`;
  expect(
    lint(code, 'consistent-token-usage').map((message) => message.messageId),
  ).toEqual(Array(3).fill('rawPixelValue'));
  expect(
    lint(
      `<Box opacity={0.5} zIndex={17} order={17} flexGrow={17} gap={0} />;`,
      'consistent-token-usage',
    ),
  ).toEqual([]);
  const numeric = `<Box gap={8 as const} />;`;
  const fix = lint(numeric, 'consistent-token-usage')[0].suggestions![0].fix;
  expect(
    numeric.slice(0, fix.range[0]) + fix.text + numeric.slice(fix.range[1]),
  ).toBe(`<Box gap={'1x' as const} />;`);
});

it('uses the same shared-style detection for property and structure rules', () => {
  for (const code of [
    `const s: Styles = { Outer: { Inner: { paddding: '1x' } } };`,
    `<Box innerStyles={({ Outer: { paddding: '1x' } } as Styles)!} />;`,
  ]) {
    expect(lint(code, 'known-property')).toHaveLength(1);
  }
  expect(
    lint(
      `<Box innerStyles={{ Outer: { fill: { 'bad |': '#surface' } } }} />;`,
      'valid-state-key',
    ),
  ).toHaveLength(1);
});

it('preserves ownership through wrapped JSX styles', () => {
  expect(
    lint(
      `import { Box } from 'unrelated';
    <Box styles={({ backgroundColor: '#surface' } as Styles)!} />;`,
      'prefer-shorthand-property',
    ),
  ).toEqual([]);
});

it('checks numeric inputs whose runtime CSS is actually measured in pixels', () => {
  for (const property of [
    'gap',
    'padding',
    'inlineSize',
    'blockBorder',
    'radius',
    'width',
    'scrollMargin',
    'outlineOffset',
  ]) {
    const css = renderStyles({ [property]: 17 })
      .rules.map((rule) => rule.declarations)
      .join('');
    expect(css, property).toContain('17px');
    expect(
      lint(`<Box ${property}={17} />;`, 'consistent-token-usage'),
    ).toHaveLength(1);
  }
});

it('does not mistake a reference before an expression for a function call', () => {
  expect(
    lint(`<Box fill="#missing-color (1x + 2x)" />;`, 'valid-color-token'),
  ).toHaveLength(1);
  expect(
    lint(
      `<Box transition="##missing-color (200ms * 2)" />;`,
      'valid-color-token',
    ),
  ).toHaveLength(1);
  expect(
    lint(`<Box gap="$missing-gap (1x + 2x)" />;`, 'valid-custom-property'),
  ).toHaveLength(1);
  expect(
    lint(
      `<Box transition="$$missing-gap (200ms * 2)" />;`,
      'valid-custom-property',
    ),
  ).toHaveLength(1);
});

describe('valid-state-key in style props', () => {
  const Box =
    factory + `const Box = tasty({ styles: {}, styleProps: ['padding'] });`;

  it.each([
    ['the default of Tasty 3', `{ '': '1x', hovered: '2x' }`, "key ''"],
    [
      'a missing operator',
      `{ _: '1x', 'hovered pressed': '2x' }`,
      'before "pressed"',
    ],
    ['no default state', `{ 'hovered pressed': '2x' }`, 'before "pressed"'],
    ['wrapped values', `({ _: '1x', ':hovr': '2x' } as const)`, "':hovr'"],
    ['a branch', `wide ? '1x' : { _: '1x', ':hovr': '2x' }`, "':hovr'"],
    ['a fallback', `wide || (tall && { ':hovr': '2x' })`, "':hovr'"],
  ])('reports %s', (_, map, text) => {
    expect(
      lint(`${Box} <Box padding={${map}} />;`, 'valid-state-key'),
    ).toMatchObject([{ message: expect.stringContaining(text) }]);
  });

  it('reads a component from another file when the map has a default', () => {
    const load = `import { Box } from './box'; import { Other } from 'other';`;
    const map = `{ _: '1x', 'hovered pressed': '2x' }`;
    expect(
      lint(
        `${load}
        <Box padding={${map}} />;
        <Other padding={${map}} />;
        <Box columns={{ 'First name': 1 }} />;
        <Box unrelated={${map}} style={${map}} />;
        <div padding={${map}} />;`,
        'valid-state-key',
      ).map(({ line }) => line),
    ).toEqual([2]);
  });

  it('leaves the props of a component that Tasty wraps', () => {
    expect(
      lint(
        `import { Table } from './table';
        ${factory}
        const Plain = (props) => null;
        const One = tasty(Table, { styles: {} });
        const Two = tasty({ as: Plain, styles: {} });
        <One columns={{ 'First name': 1 }} />;
        <Two columns={{ 'First name': 1 }} />;`,
        'valid-state-key',
      ),
    ).toEqual([]);
  });

  it('leaves a prop that the element passes on, and valid maps', () => {
    expect(
      lint(
        `${Box}
        <Box margin={{ 'First name': 1 }} />;
        <Box padding={{ _: '1x', __: '2x', 'hovered & !disabled': '3x' }} />;`,
        'valid-state-key',
      ),
    ).toEqual([]);
  });
});

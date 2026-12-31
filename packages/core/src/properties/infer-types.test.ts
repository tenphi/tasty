import type { PropertyDefinition } from '../injector/types';

import { createPropertyGraph, inferPropertyTypes } from './infer-types';

/** The syntax of each property that one or more rules give a type. */
function syntaxes(...declarations: string[]): Record<string, string> {
  const types = inferPropertyTypes(
    declarations.map((text) => ({ declarations: text })),
  );
  return Object.fromEntries(
    [...types].map(([name, { syntax }]) => [name, syntax!]),
  );
}

describe('inferPropertyTypes', () => {
  it.each([
    ['--scale: 1', '<number>', '0'],
    ['--gap: 10px', '<length-percentage>', '0px'],
    ['--progress: 50%', '<length-percentage>', '0px'],
    ['--rotation: 45deg', '<angle>', '0deg'],
    ['--delay: 300ms', '<time>', '0s'],
  ])('reads the value of "%s"', (declaration, syntax, initialValue) => {
    const types = inferPropertyTypes([{ declarations: declaration }]);

    expect([...types.values()]).toEqual([{ syntax, initialValue }]);
  });

  // The value can be a reference, or look like another type.
  it.each([
    ['--theme-color: var(--purple-color)', '<color>', 'transparent'],
    ['--heading-line-height: var(--lh)', '<number> | <length-percentage>', '0'],
    ['--line-height: 1.5', '<number> | <length-percentage>', '0'],
    ['--body-line-height: 24px', '<number> | <length-percentage>', '0'],
    ['--opacity: var(--op)', '<number> | <percentage>', '0'],
    ['--bg-opacity: 50%', '<number> | <percentage>', '0'],
  ])('reads the name in "%s"', (declaration, syntax, initialValue) => {
    const types = inferPropertyTypes([{ declarations: declaration }]);

    expect([...types.values()]).toEqual([{ syntax, initialValue }]);
  });

  it.each([
    '--gap: calc(1px + 2px)',
    '--gap: var(--a) var(--b)',
    '--display: auto',
    '--zero: 0',
    'color: red; font-size: 16px',
    '--gap: 10px\nnonsense',
    // An empty custom property is no color, whatever its name says.
    '--brand-color:   ',
    '--heading-color: inherit',
    '--heading-line-height: unset',
    '--bg-opacity: initial',
  ])('finds no type in "%s"', (declarations) => {
    expect(syntaxes(declarations)).toEqual({});
  });

  describe('a value that depends on the element that uses it', () => {
    it.each([
      '--a: 1em',
      '--a: -.5EM',
      '--a: 1e2ex',
      '--a: 1.5e-2ch',
      '--a: 2ch',
      '--a: 1cap',
      '--a: 1ic',
      '--a: 1.5lh',
      '--a: 10cqw',
      '--a: 10cqmin',
      '--a: 1vi',
      '--a: 1svb',
      '--a: calc(1px + 2em)',
      '--a: calc(100%*-1em)',
      '--a: 0 1px 2em red',
      '--a: calc(1px * sibling-index())',
      '--a: var(--b, 1em)',
      '--a-color: light-dark(red, blue)',
      '--a-color: Canvas',
      '--a-color: color-mix(in srgb,buttontext 50%,red)',
      '--a-line-height: 1.5em',
      '--a-line-height: normal',
      '--a-line-height: 1.5rlh',
      '--a-font-size: 1.25rem',
      '--a-font-size: calc(1rem + 1vw)',
    ])('has no type: "%s"', (declarations) => {
      expect(Object.values(syntaxes(declarations))).toEqual(['*']);
    });

    it.each([
      ['--a: 1rem', '<length-percentage>'],
      ['--a: 1rlh', '<length-percentage>'],
      ['--a: 1vw', '<length-percentage>'],
      ['--a-line-height: 1.5', '<number> | <length-percentage>'],
      ['--a-font-size: 20px', '<length-percentage>'],
      // Parts of a name or of a color.
      ['--a-color: var(--canvas-color)', '<color>'],
      ['--a-color: var(--size-1em)', '<color>'],
      ['--a-color: var(--x1em)', '<color>'],
      ['--a-color: #1ec0ca', '<color>'],
      [
        '--a-line-height: var(--normal-line-height)',
        '<number> | <length-percentage>',
      ],
      ['--a-line-height: var(--size-2rem)', '<number> | <length-percentage>'],
    ])('is not "%s"', (declarations, syntax) => {
      expect(Object.values(syntaxes(declarations))).toEqual([syntax]);
    });

    it('wins over the other values of the property, in any order', () => {
      expect(syntaxes('--a: 1px; --b: 1em', '--a: 1em; --b: 1px')).toEqual({
        '--a': '*',
        '--b': '*',
      });
    });

    it('takes the type of each property that refers to it', () => {
      expect(
        syntaxes(
          '--a: var(--b); --b: calc(var( --c ) * 2); --c: 1em; --d: 1px',
          '--e-color: rgb(from var(--f-color) r g b / .5); --f-color: Canvas',
          '--g-line-height: var(--h, var(--c)); --i: var(--d)',
        ),
      ).toEqual({
        '--a': '*',
        '--b': '*',
        '--c': '*',
        '--d': '<length-percentage>',
        '--e-color': '*',
        '--f-color': '*',
        '--g-line-height': '*',
        '--i': '<length-percentage>',
      });
    });
  });

  it('reads a declaration with a `;` in its value to the end', () => {
    expect(
      syntaxes(
        '--a-color: if(style(--b: 1): red; else: light-dark(red, blue)); --c: 1px',
        '--d-line-height: if(style(--b: 1): 1.5; else: 2em); --e: 1s',
        '--f: if(style(--b: 1): 1; else: var(--g)); --g: 1em',
        `--h: ";"; --i: url("a;b"); --j: 1deg`,
      ),
    ).toEqual({
      '--a-color': '*',
      '--c': '<length-percentage>',
      '--d-line-height': '*',
      '--e': '<time>',
      '--f': '*',
      '--g': '*',
      '--j': '<angle>',
    });
  });

  it('reads every declaration of every rule', () => {
    // The last declaration of a block can end with a line break.
    expect(
      syntaxes('--a: 1; --b: 10px;', 'color: red', '\n  --c: 1s;\n  --d: 2s\n'),
    ).toEqual({
      '--a': '<number>',
      '--b': '<length-percentage>',
      '--c': '<time>',
      '--d': '<time>',
    });
  });

  describe('values with no type in common', () => {
    it.each([
      ['10px', 'auto'],
      ['10px', 'none'],
      ['10px', '4px 8px'],
      ['10px', '1px, 2px'],
      ['10px', 'calc(1px * 2) var(--b)'],
      ['10px', 'minmax(0, 1fr)'],
      ['10px', '1fr'],
      ['10px', 'url(a.png)'],
      ['1', 'bold'],
      ['1', '1px'],
      ['1s', '1deg'],
      ['100px', '"text"'],
    ])('leave the property without a type: %s and %s', (a, b) => {
      expect(syntaxes(`--a: ${a}`, `--a: ${b}`)).toEqual({ '--a': '*' });
      expect(syntaxes(`--a: ${b}`, `--a: ${a}`)).toEqual({ '--a': '*' });
    });

    // The browser takes these for a property of every type, or finds out what
    // they are.
    it.each([
      '50%',
      '0',
      '-0.0',
      'inherit',
      'revert-layer',
      'calc(1px + (2px * 3))',
      'min(1px, 2px)',
      'max(1px, 2px)',
      'clamp(1px, 2vw, 3px)',
      'round(1.5px, 1px)',
      'var(--b)',
      'var(--b, var(--c, 1px))',
      'env(safe-area-inset-top)',
      'if(media(print): 1px; else: 2px)',
      '--double(2px)',
    ])('are not a length and "%s"', (value) => {
      for (const rules of [
        ['--a: 1px', `--a: ${value}`],
        [`--a: ${value}`, '--a: 1px'],
      ]) {
        expect(syntaxes(...rules)['--a']).toBe('<length-percentage>');
      }
    });

    it('can come through a reference', () => {
      for (const value of ['auto', '1s']) {
        const types = inferPropertyTypes([
          { selector: '.t', declarations: `--a: 1px; --b: ${value}` },
          { selector: '.t:hover', declarations: '--a: var(--c)' },
          { selector: '.t', declarations: '--c: var(--b)' },
        ]);
        expect(types.get('--a')!.syntax).toBe('*');
        expect(types.get('--c')?.syntax).toBe(
          value === '1s' ? '<time>' : undefined,
        );
      }
    });

    it('take the type of what refers to the property', () => {
      expect(syntaxes('--a: 1px; --b: var(--a)', '--a: auto')).toEqual({
        '--a': '*',
        '--b': '*',
      });
    });
  });

  it('has no type when the root element inherits it', () => {
    const root = {
      selector: ':root',
      declarations: '--heading-color: inherit',
    };
    const card = { selector: '.card', declarations: '--heading-color: red' };
    const untyped = { syntax: '*' };

    for (const rules of [[root], [root, card], [card, root]]) {
      expect(inferPropertyTypes(rules).get('--heading-color')).toEqual(untyped);
    }
  });

  describe('a reference to another property', () => {
    it.each([
      ['before it', '--a: var(--b); --b: 2s', '--a'],
      ['after it', '--b: 2s; --c: var(--b)', '--c'],
      ['in a rule before it', '--c: var(--b)|--b: 2s', '--c'],
      [
        'through others',
        '--a: var(--d); --b: 2s; --c: var(--b); --d: var(--c)',
        '--a',
      ],
      ['in one state', '--c: var(--b)|--c: calc(1s * 2)|--b: 2s', '--c'],
      [
        'that refers back in one state',
        '--b: var(--c)|--b: 2s|--c: var(--b)',
        '--c',
      ],
    ])('gets its type, %s', (_, rules, name) => {
      expect(syntaxes(...rules.split('|'))[name]).toBe('<time>');
    });

    it('gets the type of a color token', () => {
      expect(
        syntaxes('--focus-color: red; --ring: var(--focus-color)'),
      ).toEqual({ '--focus-color': '<color>', '--ring': '<color>' });
    });

    it.each([
      ['the rules do not set the other one', '--size: var(--size-md)'],
      ['the other one has no type', '--a: var(--b); --b: auto'],
      ['they refer to each other', '--a: var(--b); --b: var(--a)'],
      ['it refers to itself', '--a: var(--a)'],
    ])('gets no type when %s', (_, declarations) => {
      expect(syntaxes(declarations)).toEqual({});
    });

    it.each(['var(--b, 1s)', 'calc(var(--b) * 2)'])(
      'gets no type in "%s"',
      (value) => {
        expect(syntaxes(`--a: ${value}; --b: 2s`)).toEqual({ '--b': '<time>' });
      },
    );

    describe('in a component with sub-elements', () => {
      const root = '.t.t';
      const title = '.t.t [data-element="Title"]';
      const icon = '.t.t > [data-element="Row"] [data-element="Icon"]:hover';
      const typeOfA = (...rules: [selector: string | null, css: string][]) =>
        inferPropertyTypes(
          rules.map(([selector, declarations]) => ({
            ...(selector && { selector }),
            declarations,
          })),
        ).get('--a')?.syntax;

      it('gets the type from the same element', () => {
        expect(typeOfA([icon, '--a: var(--b)'], [icon, '--b: 2s'])).toBe(
          '<time>',
        );
      });

      // It would lose the fallback in `($a, 4x)`, although nothing sets `--b`
      // for this element.
      it('gets no type from another element', () => {
        expect(typeOfA([icon, '--a: var(--b)'], [title, '--b: 2s'])).toBe(
          undefined,
        );
        expect(typeOfA([icon, '--a: var(--b)'], [root, '--b: 2s'])).toBe(
          undefined,
        );
      });

      it('gets the type from the keyframes, which any element can use', () => {
        expect(
          typeOfA(
            [null, '--b: 2s'],
            [title, '--c: 1'],
            [icon, '--a: var(--b)'],
          ),
        ).toBe('<time>');
        expect(typeOfA([null, '--a: var(--b)'], [title, '--b: 2s'])).toBe(
          '<time>',
        );
      });
    });

    it('works with a name outside ASCII', () => {
      expect(
        syntaxes('--größe-color: red; --тень: var(--größe-color)'),
      ).toEqual({ '--größe-color': '<color>', '--тень': '<color>' });
    });

    it('has no type when two references have two, under any name', () => {
      const typeOf = (name: string, [x, y]: string[]) =>
        syntaxes(
          [`--${name}: var(--${x})`, `--${x}: 2s`, `--${y}: 1px`]
            .sort()
            .join(';'),
          `--${name}: var(--${y})`,
        )[`--${name}`];

      for (const name of ['a', 'm', 'z']) {
        expect(typeOf(name, ['b', 'c'])).toBe('*');
        expect(typeOf(name, ['c', 'b'])).toBe('*');
      }
    });
  });

  describe('a reference in other rules of the page', () => {
    const TEXT = '--text-color: light-dark(black, white)';
    const LINK = '--link-color: var(--text-color)';
    const LABEL = '--label-color: var(--link-color)';

    /** The properties without a type after one call for each argument. */
    function untypedAfter(
      calls: string[],
      graph = createPropertyGraph(),
      definitions?: ReadonlyMap<string, PropertyDefinition>,
    ): string[] {
      const syntaxes = new Map<string, string>();
      for (const declarations of calls) {
        const types = inferPropertyTypes(
          [{ declarations }],
          graph,
          definitions,
        );
        for (const [name, { syntax }] of types) {
          if (syntaxes.get(name) !== '*') syntaxes.set(name, syntax!);
        }
      }
      return [...syntaxes]
        .filter(([, syntax]) => syntax === '*')
        .map(([name]) => name)
        .sort();
    }

    it.each([
      [[TEXT, LINK, LABEL]],
      [[TEXT, LABEL, LINK]],
      [[LINK, TEXT, LABEL]],
      [[LINK, LABEL, TEXT]],
      [[LABEL, TEXT, LINK]],
      [[LABEL, LINK, TEXT]],
      [[`${LABEL}; ${TEXT}`, LINK]],
    ])('has no type when the target has none: %j', (calls) => {
      expect(untypedAfter(calls)).toEqual([
        '--label-color',
        '--link-color',
        '--text-color',
      ]);
    });

    it.each([
      'color-mix(in oklab, red, var(--text-color))',
      'var(--missing, var(--text-color))',
      'VAR( --text-color )',
    ])('can be anywhere in the value: %s', (value) => {
      for (const calls of [
        [`--a: ${value}`, TEXT],
        [TEXT, `--a: ${value}`],
      ]) {
        expect(untypedAfter(calls)).toEqual(['--a', '--text-color']);
      }
    });

    it('ends when the references go in a circle', () => {
      const circle = ['--a: var(--b)', '--b: var(--c)', '--c: var(--a)'];

      expect(untypedAfter(circle)).toEqual([]);
      expect(untypedAfter([...circle, '--b: 1em'])).toEqual([
        '--a',
        '--b',
        '--c',
      ]);
    });

    it('comes with each later value of the target', () => {
      const graph = createPropertyGraph();
      untypedAfter([LABEL, LINK, TEXT], graph);

      expect(untypedAfter(['--text-color: Canvas'], graph)).toEqual([
        '--label-color',
        '--link-color',
        '--text-color',
      ]);
    });

    it.each([
      [{ syntax: '<color>' }, ['--text-color']],
      [{ syntax: '*' }, ['--label-color', '--link-color', '--text-color']],
      [{}, ['--label-color', '--link-color', '--text-color']],
    ])(
      'has its type when the target is defined with one: %j',
      (link, names) => {
        const definitions = new Map([['--link-color', link]]);

        for (const calls of [
          [TEXT, LINK, LABEL],
          [LABEL, LINK, TEXT],
        ]) {
          expect(untypedAfter(calls, undefined, definitions)).toEqual(names);
        }
      },
    );

    it('has no type when another call has a value of another kind', () => {
      for (const calls of [
        ['--a: 1px', '--a: auto', '--b: var(--a)'],
        ['--b: var(--a)', '--a: auto', '--a: 1px'],
        ['--a: 1', '--b: var(--a)', '--a: 1px'],
      ]) {
        expect(untypedAfter(calls)).toEqual(['--a', '--b']);
      }
      expect(untypedAfter(['--a: auto', '--a: 1px 2px', '--a: 0'])).toEqual([]);

      const configured = createPropertyGraph();
      untypedAfter(['--a: 1px; --b: var(--a)'], configured);
      expect(
        untypedAfter(
          ['--a: auto'],
          createPropertyGraph(() => configured),
        ),
      ).toEqual(['--a', '--b']);
    });

    // `auto` is no length, so `--a` can't have that type.
    it.each(['var(--b)', 'var(--b, 2px)', 'var(--c)'])(
      'has no type when the target is a word: %s',
      (value) => {
        const word = '--b: auto';
        const chain = '--c: var(--b)';
        const type = '--a: 1px';
        const reference = `--a: ${value}`;

        for (const calls of [
          [word, chain, type, reference],
          [word, reference, chain, type],
          [reference, type, word, chain],
          [reference, chain, word, type],
          [type, chain, reference, word],
          [type, reference, word, chain],
        ]) {
          expect(untypedAfter(calls)).toEqual(['--a']);
        }
      },
    );

    it('can be a part of a color', () => {
      for (const calls of [
        ['--rgb: 1 2 3', '--a-color: rgb(var(--rgb) / .5)', '--a-color: red'],
        ['--a-color: rgb(var(--rgb) / .5)', '--a-color: red', '--rgb: 1 2 3'],
      ]) {
        expect(untypedAfter(calls)).toEqual([]);
      }
    });

    it('gets no type from another call', () => {
      const graph = createPropertyGraph();
      inferPropertyTypes([{ declarations: '--b: 2s' }], graph);

      expect(
        inferPropertyTypes([{ declarations: '--a: var(--b)' }], graph).size,
      ).toBe(0);
    });

    it('can go to a configured property and back, and leaves its graph alone', () => {
      const configured = createPropertyGraph();
      untypedAfter([TEXT, LINK, '--size: var(--pad)'], configured);
      const before = structuredClone(configured);
      const graph = createPropertyGraph(() => configured);

      expect(
        untypedAfter([LABEL, '--gap: var(--pad)', '--pad: 1em'], graph),
      ).toEqual(['--gap', '--label-color', '--pad', '--size']);
      expect(configured).toEqual(before);
    });

    it('asks for the configured properties only when it needs them', () => {
      const getConfigured = vi.fn(createPropertyGraph);
      const graph = createPropertyGraph(() => getConfigured());

      untypedAfter(['color: var(--text-color); --a: 0'], graph);
      expect(getConfigured).not.toHaveBeenCalled();

      untypedAfter([LINK], graph);
      expect(getConfigured).toHaveBeenCalled();
    });
  });
});

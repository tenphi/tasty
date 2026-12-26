import { inferPropertyTypes } from './infer-types';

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
  ])('finds no type in "%s"', (declarations) => {
    expect(syntaxes(declarations)).toEqual({});
  });

  it('reads every declaration of every rule, and the first type wins', () => {
    // The last declaration of a block can end with a line break.
    expect(
      syntaxes('--a: 1; --b: 10px;', 'color: red', '\n  --c: 1s;\n  --a: 2s\n'),
    ).toEqual({
      '--a': '<number>',
      '--b': '<length-percentage>',
      '--c': '<time>',
    });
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

    // Two references can have two types. The value that comes first decides, not
    // a name.
    it('has the same type under any name', () => {
      const typeOf = (name: string, [x, y]: string[]) =>
        syntaxes(
          [`--${name}: var(--${x})`, `--${x}: 2s`, `--${y}: 1px`]
            .sort()
            .join(';'),
          `--${name}: var(--${y})`,
        )[`--${name}`];

      for (const name of ['a', 'm', 'z']) {
        expect(typeOf(name, ['b', 'c'])).toBe('<time>');
        expect(typeOf(name, ['c', 'b'])).toBe('<time>');
      }
    });
  });
});

import { okhslFunction } from '../plugins/okhsl-plugin';

import { StyleParser } from './parser';
import type { StyleDetails } from './types';

const parser = new StyleParser({
  functions: {
    okhsl: okhslFunction,
    sum(parsed: StyleDetails[]) {
      return `calc(${parsed
        .map((s) => s.values[0])
        .filter(Boolean)
        .join(' + ')})`;
    },
    colorize(parsed: StyleDetails[]) {
      // Returns a color value - should be classified as color
      return `rgb(${parsed.map((s) => s.input).join(', ')})`;
    },
  },
  units: {
    x: '8px',
    r: 'var(--radius)',
    cr: 'var(--card-radius)',
    bw: 'var(--border-width)',
    ow: 'var(--outline-width)',
    sf: (v) => `minmax(0, ${v}fr)`, // function handler that returns complete CSS value
  },
});

describe('StyleProcessor', () => {
  test('parses custom units and values', () => {
    const result = parser.process('1x 2x 3cr 1bw 4ow');
    expect(result.groups[0].values).toEqual([
      '8px', // raw unit: 1 * 8px = 8px
      '16px', // raw unit: 2 * 8px = 16px
      'calc(3 * var(--card-radius))', // non-raw unit: uses calc()
      'var(--border-width)', // non-raw unit: 1x returns base directly
      'calc(4 * var(--outline-width))', // non-raw unit: uses calc()
    ]);
  });

  test('parses color tokens and color functions', () => {
    const result = parser.process(
      '#dark #purple.0 #purple.5 #purple.05 rgb(10,20,30) hsl(10,20%,30%)',
    );
    expect(result.groups[0].colors).toEqual([
      'var(--dark-color)',
      'color-mix(in oklab, var(--purple-color) 0%, transparent)',
      'color-mix(in oklab, var(--purple-color) 50%, transparent)',
      'color-mix(in oklab, var(--purple-color) 5%, transparent)',
      'rgb(10,20,30)',
      'hsl(10,20%,30%)',
    ]);
  });

  test('parses custom properties', () => {
    const result = parser.process('$my-gap ($my-gap, 2x)');
    expect(result.groups[0].values).toEqual([
      'var(--my-gap)',
      'var(--my-gap, 16px)', // raw unit: 2 * 8px = 16px
    ]);
  });

  test('parses double-prefix tokens for literal property names', () => {
    // $$name outputs --name (the literal CSS property name)
    const result1 = parser.process('$$gradient-angle 0.3s');
    expect(result1.output).toBe('--gradient-angle 0.3s');

    // ##name outputs --name-color (the literal CSS color property name)
    const result2 = parser.process('##theme 0.3s');
    expect(result2.output).toBe('--theme-color 0.3s');

    // Combined in transition-like syntax
    const result3 = parser.process('$$rotation 0.2s ease-out, ##accent 0.3s');
    expect(result3.output).toBe(
      '--rotation 0.2s ease-out, --accent-color 0.3s',
    );
  });

  test('parses $$name(...) as custom @function calls', () => {
    // Simple literal arg
    expect(parser.process('$$negative(10px)').output).toBe('--negative(10px)');

    // Args are parsed: custom unit (x: '8px' raw → 16px) and tokens
    expect(parser.process('$$negative(2x)').output).toBe('--negative(16px)');

    // Color-token argument inside the call
    expect(parser.process('$$shadow(#brandx)').output).toBe(
      '--shadow(var(--brandx-color))',
    );

    // Multiple comma-separated args preserved
    expect(parser.process('$$clamp(1x, 2x)').output).toBe('--clamp(8px, 16px)');

    // No-arg call
    expect(parser.process('$$now()').output).toBe('--now()');
  });

  test('parses value modifiers', () => {
    const result = parser.process(
      'none auto max-content min-content fit-content stretch space-between',
    );
    expect(result.groups[0].values).toEqual([
      'auto',
      'max-content',
      'min-content',
      'fit-content',
      'stretch',
    ]);
    expect(result.groups[0].mods).toEqual(['none', 'space-between']);
  });

  test('parses modifiers', () => {
    const result = parser.process('styled thin always');
    expect(result.groups[0].mods).toEqual(['styled', 'thin', 'always']);
  });

  test('parses user functions and nested functions', () => {
    const result = parser.process('sum(1x, 2r, 3cr) min(1x, 2r)');
    expect(result.groups[0].values).toEqual([
      'calc(8px + calc(2 * var(--radius)) + calc(3 * var(--card-radius)))',
      'min(8px, calc(2 * var(--radius)))',
    ]);
  });

  test('splits by top-level comma', () => {
    const result = parser.process('1bw top #purple, 1ow right #dark-05');
    expect(result.groups.length).toBe(2);
    expect(result.groups[0].values).toEqual(['var(--border-width)']);
    expect(result.groups[0].colors).toEqual(['var(--purple-color)']);
    expect(result.groups[1].values).toEqual(['var(--outline-width)']);
    expect(result.groups[1].colors).toEqual(['var(--dark-05-color)']);
    expect(result.output).toEqual(
      'var(--border-width) top var(--purple-color), var(--outline-width) right var(--dark-05-color)',
    );
    expect(result.groups[0].mods).toEqual(['top']);
    expect(result.groups[1].mods).toEqual(['right']);
  });

  test('splits by top-level slash into parts', () => {
    const result = parser.process('2px solid #red / 4px');
    expect(result.groups.length).toBe(1);
    expect(result.groups[0].parts.length).toBe(2);

    // First part: 2px solid #red
    expect(result.groups[0].parts[0].values).toEqual(['2px']);
    expect(result.groups[0].parts[0].mods).toEqual(['solid']);
    expect(result.groups[0].parts[0].colors).toEqual(['var(--red-color)']);
    expect(result.groups[0].parts[0].output).toEqual(
      '2px solid var(--red-color)',
    );

    // Second part: 4px
    expect(result.groups[0].parts[1].values).toEqual(['4px']);
    expect(result.groups[0].parts[1].mods).toEqual([]);
    expect(result.groups[0].parts[1].colors).toEqual([]);
    expect(result.groups[0].parts[1].output).toEqual('4px');

    // Aggregated group-level arrays (backward compatible)
    expect(result.groups[0].values).toEqual(['2px', '4px']);
    expect(result.groups[0].mods).toEqual(['solid']);
    expect(result.groups[0].colors).toEqual(['var(--red-color)']);

    // Output with slash separator
    expect(result.groups[0].output).toEqual('2px solid var(--red-color) / 4px');
  });

  test('handles multiple slash-separated parts', () => {
    const result = parser.process('ellipsis / 3 / hidden');
    expect(result.groups.length).toBe(1);
    expect(result.groups[0].parts.length).toBe(3);

    expect(result.groups[0].parts[0].mods).toEqual(['ellipsis']);
    expect(result.groups[0].parts[1].values).toEqual(['3']);
    expect(result.groups[0].parts[2].mods).toEqual(['hidden']);

    expect(result.groups[0].output).toEqual('ellipsis / 3 / hidden');
  });

  test('combines comma and slash separators correctly', () => {
    const result = parser.process('1x / 2x, 3x / 4x');
    expect(result.groups.length).toBe(2);

    // First group: 1x / 2x
    expect(result.groups[0].parts.length).toBe(2);
    expect(result.groups[0].parts[0].values).toEqual(['8px']);
    expect(result.groups[0].parts[1].values).toEqual(['16px']);
    expect(result.groups[0].output).toEqual('8px / 16px');

    // Second group: 3x / 4x
    expect(result.groups[1].parts.length).toBe(2);
    expect(result.groups[1].parts[0].values).toEqual(['24px']);
    expect(result.groups[1].parts[1].values).toEqual(['32px']);
    expect(result.groups[1].output).toEqual('24px / 32px');
  });

  test('single value has one part', () => {
    const result = parser.process('2x #purple');
    expect(result.groups.length).toBe(1);
    expect(result.groups[0].parts.length).toBe(1);
    expect(result.groups[0].parts[0].values).toEqual(['16px']);
    expect(result.groups[0].parts[0].colors).toEqual(['var(--purple-color)']);
  });

  test('slash inside parentheses is not treated as separator', () => {
    // URL with path containing slash
    const result = parser.process('url(path/to/image.png) / 2x');
    expect(result.groups.length).toBe(1);
    expect(result.groups[0].parts.length).toBe(2);
    expect(result.groups[0].parts[0].values).toEqual([
      'url(path/to/image.png)',
    ]);
    expect(result.groups[0].parts[1].values).toEqual(['16px']);
  });

  test('handles edge cases and whitespace', () => {
    const result = parser.process('  2x   (100% - 2r)   max-content  ');
    expect(result.groups[0].values[0]).toBe('16px'); // raw unit: 2 * 8px
    expect(result.groups[0].values[1]).toBe(
      'calc(100% - calc(2 * var(--radius)))',
    );
    expect(result.groups[0].values[2]).toBe('max-content');
  });

  test('keeps the backward-compatible empty group shape', () => {
    const result = parser.process('');

    expect(result.output).toBe('');
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].parts).toHaveLength(1);
    expect(result.groups[0].all).toEqual([]);
  });

  test('ignores parentheses and separators inside quoted strings', () => {
    const result = parser.process('"(not / a, group" 2x');

    expect(result.output).toBe('"(not / a, group" 16px');
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].parts).toHaveLength(1);
  });

  test('caches results', () => {
    const a = parser.process('2x 3cr');
    const b = parser.process('2x 3cr');
    expect(a.groups).toBe(b.groups); // should be the same object from cache
  });

  test('parses linear-gradient value', () => {
    const gradients = 'linear-gradient(90deg, #a1b2c3 0%, #000 100%)';
    const result = parser.process(gradients);
    expect(result.groups[0].values[0]).toEqual(
      'linear-gradient(90deg, var(--a1b2c3-color, #a1b2c3) 0%, var(--000-color, #000) 100%)',
    );
  });

  test('parses drop shadow value', () => {
    const dropShadow = 'drop-shadow(1x 2x 3x #dark.5)';
    const result = parser.process(dropShadow);
    expect(result.groups[0].values[0]).toEqual(
      'drop-shadow(8px 16px 24px color-mix(in oklab, var(--dark-color) 50%, transparent))', // raw units calculated
    );
  });

  test('parses background value with url and gradient', () => {
    const background =
      'url(image.png) no-repeat center/cover, linear-gradient(45deg, red, blue)';
    const result = parser.process(background);
    expect(result.output).toEqual(background);
    expect(result.groups[0].values).toEqual([
      'url(image.png) no-repeat center/cover',
    ]);
    expect(result.groups[1].values).toEqual([
      'linear-gradient(45deg, red, blue)',
    ]);
  });

  test('parses grid-template-columns value', () => {
    const grid = '1fr 2fr minmax(100px, 1fr)';
    const result = parser.process(grid);
    expect(result.output).toEqual(grid);
    expect(result.groups[0].values).toEqual([
      '1fr',
      '2fr',
      'minmax(100px, 1fr)',
    ]);
  });

  test('parses fractional unit values', () => {
    const result = parser.process('.75x');
    expect(result.groups[0].values[0]).toBe('6px'); // raw unit: 0.75 * 8px = 6px
  });

  test('parses an exponent, but not the `e` of a unit', () => {
    const { values } = parser.process('5e-1x -1.5e-7r 2E3x 4e2 1e-7px 1em')
      .groups[0];
    expect(values).toEqual([
      '4px',
      'calc(-1.5e-7 * var(--radius))',
      '16000px',
      '4e2',
      '1e-7px',
      '1em',
    ]);
  });

  test('parses negative unit values', () => {
    const result = parser.process('-2x -.5r');
    expect(result.groups[0].values).toEqual([
      '-16px', // raw unit: -2 * 8px = -16px
      'calc(-0.5 * var(--radius))', // non-raw unit: uses calc()
    ]);
  });

  test('treats custom var/$ colors as colors', () => {
    const res = parser.process('$clear-color var(--clear-color)');
    expect(res.groups[0].colors).toEqual([
      'var(--clear-color)',
      'var(--clear-color)',
    ]);
  });

  test('recognises transparent keyword as color', () => {
    const r = parser.process('transparent 1x');
    expect(r.groups[0].colors).toEqual(['transparent']);
    expect(r.groups[0].values).toContain('8px'); // raw unit
  });

  test('handles hyphenated #color names', () => {
    const r = parser.process('#dark-02');
    expect(r.groups[0].colors).toEqual(['var(--dark-02-color)']);
  });

  test('parses empty string literal', () => {
    const res = parser.process('""');
    expect(res.groups[0].values).toEqual(['""']);
  });

  test('parses calc with custom props inside parentheses', () => {
    const expr = '($slider-range-end - $slider-range-start)';
    const res = parser.process(expr);
    expect(res.groups[0].values).toEqual([
      'calc(var(--slider-range-end) - var(--slider-range-start))',
    ]);
  });

  test('parses new custom property with fallback syntax', () => {
    const result = parser.process(
      '($custom-margin, 1x) ($theme-color, #purple)',
    );
    // $theme-color ends with -color, so it is filed as a color *and* as a value:
    // the suffix is a hint, not a type, and a handler reading `values` must not
    // come up empty (see Bucket.ColorValue).
    expect(result.groups[0].values).toEqual([
      'var(--custom-margin, 8px)', // raw unit fallback
      'var(--theme-color, var(--purple-color))',
    ]);
    expect(result.groups[0].colors).toEqual([
      'var(--theme-color, var(--purple-color))',
    ]);
  });

  test('parses new custom property syntax in complex expressions', () => {
    const result = parser.process('(100% - (2 * ($custom-gap, 1x)))');
    expect(result.groups[0].values).toEqual([
      'calc(100% - calc(2 * var(--custom-gap, 8px)))', // raw unit fallback
    ]);
  });

  test('distinguishes between functions and custom property fallbacks', () => {
    // Test function with custom property as first argument
    const result1 = parser.process('sum($my-prop, 2x)');
    expect(result1.groups[0].values).toEqual([
      'calc(var(--my-prop) + 16px)', // raw unit: 2 * 8px = 16px
    ]);

    // Test custom property with fallback
    const result2 = parser.process('($my-prop, 2x)');
    expect(result2.groups[0].values).toEqual([
      'var(--my-prop, 16px)', // raw unit fallback
    ]);

    // Test multiple scenarios in one expression
    const result3 = parser.process('sum($a, $b) ($fallback-prop, 1x)');
    expect(result3.groups[0].values).toEqual([
      'calc(var(--a) + var(--b))',
      'var(--fallback-prop, 8px)', // raw unit fallback
    ]);

    // Test edge case: function with custom property fallback as argument
    const result4 = parser.process('sum(($prop-a, 1x), ($prop-b, 2x))');
    expect(result4.groups[0].values).toEqual([
      'calc(var(--prop-a, 8px) + var(--prop-b, 16px))', // raw unit fallbacks
    ]);

    // Test color functions with custom properties
    const result5 = parser.process('rgb($red, $green, $blue)');
    expect(result5.groups[0].colors).toEqual([
      'rgb(var(--red),var(--green),var(--blue))',
    ]);

    // Test generic function (not user-defined)
    const result6 = parser.process('min($width, 100%)');
    expect(result6.groups[0].values).toEqual(['min(var(--width), 100%)']);

    // Test critical edge case: ensure no ambiguity in parsing order
    // Function name 'sum' vs custom property fallback starting with 'sum'
    const result7 = parser.process('sum($a, $b) ($sum, fallback)');
    expect(result7.groups[0].values).toEqual([
      'calc(var(--a) + var(--b))', // Function call
      'var(--sum, fallback)', // Custom property fallback (not a function)
    ]);
  });

  test('validates CSS custom property names correctly', () => {
    // Valid names
    const result1 = parser.process(
      '$valid-name $_underscore $hyphen-ok $abc123',
    );
    expect(result1.groups[0].values).toEqual([
      'var(--valid-name)',
      'var(--_underscore)',
      'var(--hyphen-ok)',
      'var(--abc123)',
    ]);

    // A name can start with a digit, as it can after `#`.
    const result2 = parser.process('$2xl ($2xl, 1x) $$2xl #a.$2xl');
    expect(result2.groups[0].all).toEqual([
      'var(--2xl)',
      'var(--2xl, 8px)',
      '--2xl',
      'color-mix(in oklab, var(--a-color) calc(var(--2xl) * 100%), transparent)',
    ]);

    // Edge case: single character names
    const result3 = parser.process('$a $_ $1 $я');
    expect(result3.groups[0].values).toEqual([
      'var(--a)',
      'var(--_)',
      'var(--1)',
      'var(--я)',
    ]);
  });

  test('comprehensive collision testing for edge cases', () => {
    // Test 1: Auto-calc vs custom property fallback - similar patterns
    const result1 = parser.process('(100% - 2x) ($gap, 1x)');
    expect(result1.groups[0].values).toEqual([
      'calc(100% - 16px)', // Auto-calc with raw unit
      'var(--gap, 8px)', // Custom property fallback with raw unit
    ]);

    // Test 2: URL with comma vs custom property fallback
    // NOTE: URLs merge with following tokens for background layers
    const result2 = parser.process(
      'url("img,with,comma.png") ($fallback, auto)',
    );
    expect(result2.groups[0].values).toEqual([
      'url("img,with,comma.png") var(--fallback, auto)', // URL merges with following token
    ]);

    // Test 3: Quoted strings that look like custom properties
    const result3 = parser.process(
      '"($not-a-prop, value)" ($real-prop, fallback)',
    );
    expect(result3.groups[0].values).toEqual([
      '"($not-a-prop, value)"', // Quoted string (not processed)
      'var(--real-prop, fallback)', // Custom property fallback
    ]);

    // Test 4: Color function with similar pattern
    const result4 = parser.process(
      'rgb($red, $green, $blue) ($color-fallback, #fff)',
    );
    // A fallback that is one color makes the reference a color too.
    expect(result4.groups[0].colors).toEqual([
      'rgb(var(--red),var(--green),var(--blue))',
      'var(--color-fallback, var(--fff-color, #fff))',
    ]);
    expect(result4.groups[0].values).toEqual([]);

    // Test 5: Nested parentheses with custom properties
    const result5 = parser.process('(($outer, 10px) + ($inner, 5px))');
    expect(result5.groups[0].values).toEqual([
      'calc(var(--outer, 10px) + var(--inner, 5px))',
    ]);

    // Test 6: Invalid custom property patterns (should not match)
    const result6 = parser.process(
      '(not-a-prop, value) (@invalid-syntax, bad)',
    );
    expect(result6.groups[0].values).toEqual([
      'calc(not-a-prop, value)', // Auto-calc (no $ prefix)
      'calc(@invalid-syntax, bad)', // Auto-calc (@ is not valid, only $ is)
    ]);

    // Test 7: Edge case with spaces and special characters
    const result7 = parser.process('( $spaced , fallback ) ($compact,nospace)');
    expect(result7.groups[0].values).toEqual([
      'var(--spaced, fallback)',
      'var(--compact, nospace)',
    ]);

    // Test 8: Edge cases with regex boundaries
    // Now properly validates CSS custom property names
    const result8 = parser.process(
      '($123valid, fallback) ($valid-name, fallback) ($_underscore, fallback) ($hyphen-ok, fallback)',
    );
    expect(result8.groups[0].values).toEqual([
      'var(--123valid, fallback)', // Valid (starts with a digit)
      'var(--valid-name, fallback)', // Valid
      'var(--_underscore, fallback)', // Valid (underscore allowed)
      'var(--hyphen-ok, fallback)', // Valid (letter followed by hyphen)
    ]);

    // Test 9: Comma separation in complex scenarios
    const result9 = parser.process('($prop1, fallback), ($prop2, fallback)');
    expect(result9.groups.length).toBe(2); // Should create two groups
    expect(result9.groups[0].values).toEqual(['var(--prop1, fallback)']);
    expect(result9.groups[1].values).toEqual(['var(--prop2, fallback)']);
  });

  test('parses color fallback syntax', () => {
    // Single fallback
    const result1 = parser.process('(#primary, #fallback)');
    expect(result1.groups[0].colors).toEqual([
      'var(--primary-color, var(--fallback-color))',
    ]);
    expect(result1.output).toBe('var(--primary-color, var(--fallback-color))');

    // Hex literal fallback
    const result2 = parser.process('(#primary, #fff)');
    expect(result2.groups[0].colors).toEqual([
      'var(--primary-color, var(--fff-color, #fff))',
    ]);

    // CSS function fallback
    const result3 = parser.process('(#primary, rgb(255 0 0))');
    expect(result3.groups[0].colors).toEqual([
      'var(--primary-color, rgb(255 0 0))',
    ]);

    // Nested fallbacks (2 levels)
    const result4 = parser.process('(#primary, (#secondary, #tertiary))');
    expect(result4.groups[0].colors).toEqual([
      'var(--primary-color, var(--secondary-color, var(--tertiary-color)))',
    ]);

    // Nested fallbacks (3+ levels)
    const result5 = parser.process('(#a, (#b, (#c, #d)))');
    expect(result5.groups[0].colors).toEqual([
      'var(--a-color, var(--b-color, var(--c-color, var(--d-color))))',
    ]);

    // Mixed nesting with literals
    const result6 = parser.process('(#primary, (#secondary, rgb(0 0 0)))');
    expect(result6.groups[0].colors).toEqual([
      'var(--primary-color, var(--secondary-color, rgb(0 0 0)))',
    ]);

    // Verify bucket classification is Color, not Value
    expect(result1.groups[0].values).toEqual([]);
    expect(result1.groups[0].mods).toEqual([]);
  });

  test('color fallback works with existing color tokens', () => {
    // Color fallback with named tokens
    const result1 = parser.process('(#placeholder, #dark-04)');
    expect(result1.groups[0].colors).toEqual([
      'var(--placeholder-color, var(--dark-04-color))',
    ]);

    // Multiple color fallbacks in one expression
    const result2 = parser.process('(#a, #b) (#c, #d)');
    expect(result2.groups[0].colors).toEqual([
      'var(--a-color, var(--b-color))',
      'var(--c-color, var(--d-color))',
    ]);

    // Color fallback with hex literal
    const result3 = parser.process('(#theme, #3366ff)');
    expect(result3.groups[0].colors).toEqual([
      'var(--theme-color, var(--3366ff-color, #3366ff))',
    ]);
  });

  test('distinguishes color fallback from custom property fallback', () => {
    // Color fallback (starts with #)
    const result1 = parser.process('(#primary, #fallback)');
    expect(result1.groups[0].colors).toEqual([
      'var(--primary-color, var(--fallback-color))',
    ]);
    expect(result1.groups[0].values).toEqual([]);

    // Custom property fallback (starts with $)
    const result2 = parser.process('($primary, $fallback)');
    expect(result2.groups[0].values).toEqual([
      'var(--primary, var(--fallback))',
    ]);
    expect(result2.groups[0].colors).toEqual([]);

    // A -color suffix files the reference under both buckets, so a color slot and
    // a value slot can each read it.
    const result3 = parser.process('($primary-color, $fallback-color)');
    expect(result3.groups[0].colors).toEqual([
      'var(--primary-color, var(--fallback-color))',
    ]);
    expect(result3.groups[0].values).toEqual([
      'var(--primary-color, var(--fallback-color))',
    ]);
    // Listed once in `all`, not twice.
    expect(result3.groups[0].all).toEqual([
      'var(--primary-color, var(--fallback-color))',
    ]);
  });

  test('skips invalid functions while parsing (for example missing closing parenthesis)', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
      /* noop */
    });

    const expr =
      'blur(10px) drop-shadow(0 0 1px oklch(from var(--dark-color) l c h / 20%)';
    const res = parser.process(expr);

    expect(res.groups[0].values).toEqual(['blur(10px)']);
    expect(parser.process('"quoted"tail("').output).toBe('');
    expect(warnSpy).toHaveBeenCalled();

    warnSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  test('parses function unit handlers correctly without double wrapping in calc()', () => {
    const result = parser.process('1sf 2sf');
    expect(result.groups[0].values).toEqual([
      'minmax(0, 1fr)', // should NOT be calc(minmax(0, 1fr))
      'minmax(0, 2fr)', // should NOT be calc(minmax(0, 2fr))
    ]);
  });

  test('handles string vs function unit handlers correctly', () => {
    // Test existing function handlers that return calc() expressions
    const result1 = parser.process('2r 3cr');
    expect(result1.groups[0].values).toEqual([
      'calc(2 * var(--radius))', // function returns complete calc() expression
      'calc(3 * var(--card-radius))', // function returns complete calc() expression
    ]);

    // Test parser with string unit (should be wrapped in calc())
    const customParser = new StyleParser({
      units: {
        gap: 'var(--my-gap)', // string unit, should be wrapped for multiplication
        func: (v) => `${v} * 10px`, // function unit, returns expression as-is
      },
    });
    const result2 = customParser.process('2gap 3func');
    expect(result2.groups[0].values).toEqual([
      'calc(2 * var(--my-gap))', // string unit gets calc() wrapping
      '3 * 10px', // function unit returns expression as-is
    ]);
  });

  test('preserves canonical casing for CSS function names', () => {
    expect(parser.process('translateX(10px)').output).toBe('translateX(10px)');
    expect(parser.process('translateY(20%)').output).toBe('translateY(20%)');
    expect(parser.process('translateZ(5px)').output).toBe('translateZ(5px)');
    expect(parser.process('scaleX(1.5)').output).toBe('scaleX(1.5)');
    expect(parser.process('scaleY(2)').output).toBe('scaleY(2)');
    expect(parser.process('scaleZ(0.5)').output).toBe('scaleZ(0.5)');
    expect(parser.process('rotateX(45deg)').output).toBe('rotateX(45deg)');
    expect(parser.process('rotateY(90deg)').output).toBe('rotateY(90deg)');
    expect(parser.process('rotateZ(180deg)').output).toBe('rotateZ(180deg)');
    expect(parser.process('skewX(10deg)').output).toBe('skewX(10deg)');
    expect(parser.process('skewY(20deg)').output).toBe('skewY(20deg)');
  });

  test('lowercase CSS functions remain unaffected', () => {
    expect(parser.process('calc(100% - 10px)').output).toBe(
      'calc(100% - 10px)',
    );
    expect(parser.process('min(1x, 100px)').output).toBe('min(8px, 100px)');
    expect(parser.process('clamp(10px, 50%, 200px)').output).toBe(
      'clamp(10px, 50%, 200px)',
    );
  });

  test('canonical casing works inside nested functions', () => {
    const result = parser.process('drop-shadow(0 0 10px translateX(5px))');
    expect(result.output).toBe('drop-shadow(0 0 10px translateX(5px))');
  });

  test('provides input property with original unparsed string for each group', () => {
    // Single group
    const result1 = parser.process('1x 2x #purple');
    expect(result1.groups[0].input).toBe('1x 2x #purple');

    // Multiple groups (comma-separated)
    const result2 = parser.process('1bw top #purple, 1ow right #dark-05');
    expect(result2.groups[0].input).toBe('1bw top #purple');
    expect(result2.groups[1].input).toBe('1ow right #dark-05');

    // With whitespace (normalized in lower-case)
    const result3 = parser.process('  2x   max-content  ');
    expect(result3.groups[0].input).toBe('2x max-content');
  });

  test('custom function receives groups with input property', () => {
    // Create a parser with a custom function that uses input
    const inputCapture: string[] = [];
    const testParser = new StyleParser({
      functions: {
        capture(parsed: StyleDetails[]) {
          inputCapture.push(...parsed.map((g) => g.input));
          return 'captured';
        },
      },
    });

    testParser.process('capture(foo bar, baz qux)');
    expect(inputCapture).toEqual(['foo bar', 'baz qux']);
  });

  test('custom function returning color is classified as color', () => {
    // colorize function returns rgb(...) which should be classified as color
    // Note: rgb() is a color function, so it processes inner and removes spaces after commas
    const result = parser.process('colorize(100, 200, 50)');
    expect(result.groups[0].colors).toEqual(['rgb(100,200,50)']);
    expect(result.groups[0].values).toEqual([]);
  });

  test('custom function returning value is classified as value', () => {
    // sum function returns calc(...) which should be classified as value
    const result = parser.process('sum(1x, 2x)');
    expect(result.groups[0].values).toEqual([
      'calc(8px + 16px)', // raw units calculated
    ]);
    expect(result.groups[0].colors).toEqual([]);
  });

  test('parses modern RGB syntax with fractional numbers', () => {
    // Fractional comma-separated values
    const result1 = parser.process('rgb(128.5, 64.3, 32.1)');
    expect(result1.groups[0].colors).toEqual(['rgb(128.5,64.3,32.1)']);

    // Space-separated integers
    const result2 = parser.process('rgb(255 128 0)');
    expect(result2.groups[0].colors).toEqual(['rgb(255 128 0)']);

    // Percentage values
    const result3 = parser.process('rgb(50%, 25%, 75%)');
    expect(result3.groups[0].colors).toEqual(['rgb(50%,25%,75%)']);

    // Space-separated with slash alpha
    const result4 = parser.process('rgb(255 128 0 / 0.5)');
    expect(result4.groups[0].colors).toEqual(['rgb(255 128 0 / 0.5)']);

    // Mixed: fractional with alpha
    const result5 = parser.process('rgb(128.5 64.3 32.1 / .75)');
    expect(result5.groups[0].colors).toEqual(['rgb(128.5 64.3 32.1 / .75)']);
  });

  test('raw units are calculated directly instead of using calc()', () => {
    // Create parser with raw unit
    const rawParser = new StyleParser({
      units: {
        px8: '8px', // raw unit
        gap: 'var(--gap)', // non-raw unit (CSS variable)
      },
    });

    // Raw unit: calculated directly
    const result1 = rawParser.process('2px8');
    expect(result1.groups[0].values).toEqual(['16px']); // 2 * 8px = 16px

    // Non-raw unit: uses calc()
    const result2 = rawParser.process('2gap');
    expect(result2.groups[0].values).toEqual(['calc(2 * var(--gap))']);

    // Raw unit with 1x multiplier returns base value
    const result3 = rawParser.process('1px8');
    expect(result3.groups[0].values).toEqual(['8px']); // 1 * 8px = 8px
  });

  test('units can reference other units recursively', () => {
    // Create parser with recursive units
    const recursiveParser = new StyleParser({
      units: {
        x: '8px', // base raw unit
        y: '2x', // references x unit -> 2 * 8px = 16px
        z: '2y', // references y unit -> 2 * 16px = 32px
      },
    });

    // Base unit
    const result1 = recursiveParser.process('1x');
    expect(result1.groups[0].values).toEqual(['8px']);

    // One level of recursion
    const result2 = recursiveParser.process('1y');
    expect(result2.groups[0].values).toEqual(['16px']); // 2 * 8px = 16px

    // Two levels of recursion
    const result3 = recursiveParser.process('1z');
    expect(result3.groups[0].values).toEqual(['32px']); // 2 * 16px = 32px

    // Multiplied recursive unit
    const result4 = recursiveParser.process('3y');
    expect(result4.groups[0].values).toEqual(['48px']); // 3 * 16px = 48px
  });

  test('mixed raw and non-raw units work correctly', () => {
    // Create parser with both types
    // Note: avoid naming custom units after native CSS units (px, rem, etc.)
    // as this shadows the native unit and causes recursive resolution
    const mixedParser = new StyleParser({
      units: {
        sp: '4px', // raw unit (spacing)
        lg: '16px', // raw unit (large)
        gap: 'var(--gap)', // non-raw unit
      },
    });

    const result = mixedParser.process('2sp 3lg 2gap');
    expect(result.groups[0].values).toEqual([
      '8px', // raw: 2 * 4px
      '48px', // raw: 3 * 16px
      'calc(2 * var(--gap))', // non-raw: uses calc()
    ]);
  });
});

describe('Predefined tokens', () => {
  // Import inline to avoid circular dependency issues at module load time
  let setGlobalPredefinedTokens: (tokens: Record<string, string>) => void;
  let resetGlobalPredefinedTokens: () => void;
  let getGlobalPredefinedTokens: () => Record<string, string> | null;

  beforeAll(async () => {
    // Dynamic import to get the functions
    const styles = await vi.importActual<any>('../utils/styles');
    setGlobalPredefinedTokens = styles.setGlobalPredefinedTokens;
    resetGlobalPredefinedTokens = styles.resetGlobalPredefinedTokens;
    getGlobalPredefinedTokens = styles.getGlobalPredefinedTokens;
  });

  beforeEach(() => {
    // Reset tokens before each test
    resetGlobalPredefinedTokens();
  });

  afterEach(() => {
    // Cleanup after tests
    resetGlobalPredefinedTokens();
  });

  test('predefined $token is replaced with its value', () => {
    setGlobalPredefinedTokens({
      $spacing: '2x',
    });

    const result = parser.process('$spacing');
    // $spacing = '2x' = 2 * 8px = 16px
    expect(result.output).toBe('16px');
  });

  test('predefined #token is replaced with color value', () => {
    setGlobalPredefinedTokens({
      '#accent': '#purple',
    });

    const result = parser.process('#accent');
    // #accent = '#purple' -> var(--purple-color)
    expect(result.output).toBe('var(--purple-color)');
  });

  test('predefined tokens work in complex expressions', () => {
    setGlobalPredefinedTokens({
      '$card-padding': '4x',
      '#surface': '#white',
    });

    const padding = parser.process('$card-padding');
    expect(padding.output).toBe('32px'); // 4 * 8px

    const fill = parser.process('#surface');
    expect(fill.output).toBe('var(--white-color)');
  });

  test('undefined tokens fall through to default behavior', () => {
    // No tokens configured
    const result = parser.process('$unknown');
    // Should use default $name -> var(--name) behavior
    expect(result.output).toBe('var(--unknown)');
  });

  test('predefined tokens can reference other tokens', () => {
    setGlobalPredefinedTokens({
      '#primary': '#purple.5',
    });

    const result = parser.process('#primary');
    // #primary = '#purple.5' -> the fade applies to the token it resolves to
    expect(result.output).toBe(
      'color-mix(in oklab, var(--purple-color) 50%, transparent)',
    );
  });

  test('opacity suffix works with predefined color tokens', () => {
    setGlobalPredefinedTokens({
      '#accent': '#purple',
    });

    // #accent.5 should resolve #accent to #purple, then apply .5 opacity
    const result = parser.process('#accent.5');
    expect(result.output).toBe(
      'color-mix(in oklab, var(--purple-color) 50%, transparent)',
    );
  });

  test('custom property opacity works with predefined color tokens', () => {
    setGlobalPredefinedTokens({
      '#accent': '#purple',
    });

    // #accent.$disabled should resolve #accent to #purple, then apply var(--disabled)
    const result = parser.process('#accent.$disabled');
    expect(result.output).toBe(
      'color-mix(in oklab, var(--purple-color) calc(var(--disabled) * 100%), transparent)',
    );
  });

  test('custom property opacity works with predefined rgb() color tokens', () => {
    setGlobalPredefinedTokens({
      '#brand': 'rgb(100 150 200)',
    });

    // #brand.$opacity should resolve to rgb with var(--opacity)
    const result = parser.process('#brand.$opacity');
    expect(result.output).toBe('rgb(100 150 200 / var(--opacity))');
  });

  test('opacity suffix works with predefined rgb() color tokens', () => {
    setGlobalPredefinedTokens({
      '#brand': 'rgb(100 150 200)',
    });

    // #brand.5 should resolve to rgb(100 150 200) with .5 opacity
    const result = parser.process('#brand.5');
    expect(result.output).toBe('rgb(100 150 200 / .5)');
  });

  test('opacity suffix works with predefined rgba() color tokens', () => {
    setGlobalPredefinedTokens({
      '#overlay': 'rgba(0, 0, 0, 0.8)',
    });

    // #overlay.5 should apply .5 opacity to rgba color
    const result = parser.process('#overlay.5');
    // Opacity is replaced, normalized to modern rgb syntax
    expect(result.output).toBe('rgb(0 0 0 / .5)');
  });

  test('opacity suffix works with predefined okhsl() color tokens', () => {
    setGlobalPredefinedTokens({
      '#vibrant': 'okhsl(250 80% 60%)',
    });

    // #vibrant.5 should convert okhsl to rgb and apply .5 opacity
    const result = parser.process('#vibrant.5');
    expect(result.output).toMatch(/^rgb\(.+ \/ \.5\)$/);
  });

  test('opacity suffix works with predefined hsl() color tokens', () => {
    setGlobalPredefinedTokens({
      '#primary': 'hsl(220 90% 50%)',
    });

    // #primary.5 should apply .5 opacity, preserving hsl color space
    const result = parser.process('#primary.5');
    expect(result.output).toBe('hsl(220 90% 50% / .5)');
  });

  test('opacity suffix works with predefined oklch() color tokens', () => {
    setGlobalPredefinedTokens({
      '#vivid': 'oklch(70% 0.15 250)',
    });

    // #vivid.5 should apply .5 opacity, preserving oklch color space
    const result = parser.process('#vivid.5');
    expect(result.output).toBe('oklch(70% 0.15 250 / .5)');
  });

  test('opacity suffix works with predefined hwb() color tokens', () => {
    setGlobalPredefinedTokens({
      '#warm': 'hwb(30 10% 20%)',
    });

    // #warm.5 should apply .5 opacity, preserving hwb color space
    const result = parser.process('#warm.5');
    expect(result.output).toBe('hwb(30 10% 20% / .5)');
  });

  test('opacity suffix preserves commas inside nested functions', () => {
    setGlobalPredefinedTokens({
      '#adaptive': 'rgb(min(100, 200), 50, 150)',
    });

    // Commas inside min() should be preserved, only top-level commas normalized
    const result = parser.process('#adaptive.5');
    expect(result.output).toBe('rgb(min(100, 200) 50 150 / .5)');
  });

  test('opacity suffix normalizes hsla to hsl', () => {
    setGlobalPredefinedTokens({
      '#legacy': 'hsla(180, 50%, 50%, 0.8)',
    });

    // Should normalize to modern hsl syntax with new alpha
    const result = parser.process('#legacy.5');
    expect(result.output).toBe('hsl(180 50% 50% / .5)');
  });

  test('legacy comma syntax rgb() is normalized to modern syntax', () => {
    setGlobalPredefinedTokens({
      '#legacy-rgb': 'rgb(100, 150, 200)',
    });

    const result = parser.process('#legacy-rgb.5');
    expect(result.output).toBe('rgb(100 150 200 / .5)');
  });

  test('legacy comma syntax hsl() is normalized to modern syntax', () => {
    setGlobalPredefinedTokens({
      '#legacy-hsl': 'hsl(220, 80%, 50%)',
    });

    const result = parser.process('#legacy-hsl.5');
    expect(result.output).toBe('hsl(220 80% 50% / .5)');
  });

  test('opacity suffix replaces percentage alpha in color tokens', () => {
    setGlobalPredefinedTokens({
      '#semi-transparent': 'rgb(0 0 0 / 50%)',
    });

    // Should replace 50% alpha with .3, not produce invalid CSS
    const result = parser.process('#semi-transparent.3');
    expect(result.output).toBe('rgb(0 0 0 / .3)');
  });

  test('opacity suffix replaces dynamic alpha expressions', () => {
    setGlobalPredefinedTokens({
      '#semi': 'rgb(0 0 0 / var(--opacity))',
    });

    const result = parser.process('#semi.5');
    // Suffix should override existing alpha (even if dynamic), not append another
    expect(result.output).toBe('rgb(0 0 0 / .5)');
  });

  test('opacity suffix replaces calc() alpha expressions', () => {
    setGlobalPredefinedTokens({
      '#semi-calc': 'rgb(0 0 0 / calc(var(--opacity) - 10%))',
    });

    const result = parser.process('#semi-calc.4');
    expect(result.output).toBe('rgb(0 0 0 / .4)');
  });

  test('opacity suffix replaces percentage alpha in legacy rgba', () => {
    setGlobalPredefinedTokens({
      '#white-overlay': 'rgba(255, 255, 255, 80%)',
    });

    const result = parser.process('#white-overlay.5');
    expect(result.output).toBe('rgb(255 255 255 / .5)');
  });

  test('opacity suffix handles rgba() without alpha (3 values)', () => {
    setGlobalPredefinedTokens({
      '#no-alpha': 'rgba(0, 0, 0)',
    });

    // Should add alpha, not strip the blue channel
    const result = parser.process('#no-alpha.5');
    expect(result.output).toBe('rgb(0 0 0 / .5)');
  });

  test('opacity suffix handles hsla() without alpha (3 values)', () => {
    setGlobalPredefinedTokens({
      '#hsl-no-alpha': 'hsla(220, 80%, 50%)',
    });

    // Should add alpha, not strip the lightness value
    const result = parser.process('#hsl-no-alpha.5');
    expect(result.output).toBe('hsl(220 80% 50% / .5)');
  });

  test('multiple predefined tokens in one expression', () => {
    setGlobalPredefinedTokens({
      $gap: '1x',
      $padding: '2x',
    });

    const result = parser.process('$gap $padding');
    expect(result.output).toBe('8px 16px');
  });

  test('predefined tokens with number values', () => {
    setGlobalPredefinedTokens({
      $size: '100',
    });

    const result = parser.process('$size');
    expect(result.output).toBe('100');
  });

  test('getGlobalPredefinedTokens includes defaults when not configured', () => {
    expect(getGlobalPredefinedTokens()).toEqual({ '#clear': 'transparent' });
  });

  test.each(['#clear', '#clear.0', '#clear.5', '#clear.$opacity', '#CLEAR.5'])(
    '%s is transparent without configuration',
    (token) => {
      const result = new StyleParser().process(token);
      expect(result.output).toBe('transparent');
      expect(result.groups[0].colors).toEqual(['transparent']);
    },
  );

  test.each(['transparent', 'TRANSPARENT', '#clear'])(
    'an alias for %s ignores opacity suffixes',
    (value) => {
      setGlobalPredefinedTokens({ '#invisible': value });

      const result = new StyleParser().process('#invisible.5 #invisible.$fade');
      expect(result.output).toBe('transparent transparent');
      expect(result.groups[0].colors).toEqual(['transparent', 'transparent']);
    },
  );

  test('reset restores the clear alias after an explicit override', async () => {
    const { getGlobalParser } = await vi.importActual<any>('../utils/styles');
    const globalParser = getGlobalParser();

    expect(globalParser.process('#clear.5').output).toBe('transparent');
    setGlobalPredefinedTokens({ '#clear': 'rgb(255 0 0)' });
    expect(globalParser.process('#clear.5').output).toBe('rgb(255 0 0 / .5)');

    resetGlobalPredefinedTokens();
    expect(globalParser.process('#clear.5').output).toBe('transparent');
  });

  test('getGlobalPredefinedTokens returns configured tokens', () => {
    setGlobalPredefinedTokens({
      $test: '10px',
    });

    expect(getGlobalPredefinedTokens()).toEqual({
      '#clear': 'transparent',
      $test: '10px',
    });
  });

  test('setGlobalPredefinedTokens merges with existing tokens', () => {
    // First call
    setGlobalPredefinedTokens({
      $a: '10px',
      $b: '20px',
    });

    // Second call should merge, not replace
    setGlobalPredefinedTokens({
      $b: '30px', // Override existing
      $c: '40px', // New token
    });

    expect(getGlobalPredefinedTokens()).toEqual({
      '#clear': 'transparent',
      $a: '10px', // Preserved from first call
      $b: '30px', // Overridden by second call
      $c: '40px', // Added by second call
    });
  });

  test('resetGlobalPredefinedTokens clears global parser cache', async () => {
    // Import the global parser to test cache clearing
    const { getGlobalParser } = await vi.importActual<any>('../utils/styles');
    const globalParser = getGlobalParser();

    // Set a token and parse it (caches the result)
    setGlobalPredefinedTokens({
      $spacing: '2x',
    });

    const resultWithToken = globalParser.process('$spacing');
    expect(resultWithToken.output).toBe('16px'); // 2x = 2 * 8px

    // Reset tokens
    resetGlobalPredefinedTokens();

    // Parse the same input - should NOT return cached result
    // Without cache clear, this would incorrectly return '16px'
    const resultAfterReset = globalParser.process('$spacing');
    expect(resultAfterReset.output).toBe('var(--spacing)'); // Default $ behavior
  });

  test('predefined tokens with uppercase are matched case-insensitively', () => {
    // Define tokens with uppercase
    setGlobalPredefinedTokens({
      $CardPadding: '4x',
      '#BrandAccent': '#purple',
    });

    // Use tokens with different case - parser lowercases input, so these should still match
    const padding = parser.process('$cardpadding');
    expect(padding.output).toBe('32px'); // 4 * 8px

    const color = parser.process('#brandaccent');
    expect(color.output).toBe('var(--purple-color)');
  });

  test('predefined token values with uppercase produce consistent CSS', () => {
    // Token value has uppercase - should produce same output as direct use
    setGlobalPredefinedTokens({
      '#accent': '#Purple',
    });

    const tokenResult = parser.process('#accent');
    const directResult = parser.process('#purple');

    // Both should produce lowercase CSS custom property names
    expect(tokenResult.output).toBe('var(--purple-color)');
    expect(directResult.output).toBe('var(--purple-color)');
    expect(tokenResult.output).toBe(directResult.output);
  });

  test('predefined token values with uppercase and alpha suffix produce consistent CSS', () => {
    // Token value has uppercase - with alpha suffix should also produce lowercase
    setGlobalPredefinedTokens({
      '#accent': '#Purple',
    });

    const tokenResult = parser.process('#accent.5');
    const directResult = parser.process('#purple.5');

    // Both should produce lowercase CSS custom property names
    const expected =
      'color-mix(in oklab, var(--purple-color) 50%, transparent)';
    expect(tokenResult.output).toBe(expected);
    expect(directResult.output).toBe(expected);
    expect(tokenResult.output).toBe(directResult.output);
  });
});

describe('Custom property opacity syntax', () => {
  test('#color.$prop uses var() for alpha', () => {
    const result = parser.process('#purple.$disabled');
    expect(result.output).toBe(
      'color-mix(in oklab, var(--purple-color) calc(var(--disabled) * 100%), transparent)',
    );
  });

  test('#color.$prop works with hyphenated names', () => {
    const result = parser.process('#dark-05.$my-opacity');
    expect(result.output).toBe(
      'color-mix(in oklab, var(--dark-05-color) calc(var(--my-opacity) * 100%), transparent)',
    );
  });

  test('#color.$prop works with underscore names', () => {
    const result = parser.process('#blue.$_private');
    expect(result.output).toBe(
      'color-mix(in oklab, var(--blue-color) calc(var(--_private) * 100%), transparent)',
    );
  });
});

describe('#current color token', () => {
  // Import inline to avoid circular dependency issues at module load time
  let setGlobalPredefinedTokens: (tokens: Record<string, string>) => void;
  let resetGlobalPredefinedTokens: () => void;
  let getGlobalPredefinedTokens: () => Record<string, string> | null;

  beforeAll(async () => {
    // Dynamic import to get the functions
    const styles = await vi.importActual<any>('../utils/styles');
    setGlobalPredefinedTokens = styles.setGlobalPredefinedTokens;
    resetGlobalPredefinedTokens = styles.resetGlobalPredefinedTokens;
    getGlobalPredefinedTokens = styles.getGlobalPredefinedTokens;
  });

  beforeEach(() => {
    resetGlobalPredefinedTokens();
  });

  afterEach(() => {
    resetGlobalPredefinedTokens();
  });

  test('#current produces currentcolor', () => {
    // The keyword itself, not `var(--current-color)`: it has to resolve against
    // each element's own color so a `#current` under a faded ancestor reads the
    // faded color.
    const result = parser.process('#current');
    expect(result.output).toBe('currentcolor');
    expect(result.groups[0].colors).toEqual(['currentcolor']);
  });

  test('#current.5 uses color-mix with 50%', () => {
    const result = parser.process('#current.5');
    expect(result.output).toBe(
      'color-mix(in oklab, currentcolor 50%, transparent)',
    );
  });

  test('#current.05 uses color-mix with 5%', () => {
    const result = parser.process('#current.05');
    expect(result.output).toBe(
      'color-mix(in oklab, currentcolor 5%, transparent)',
    );
  });

  test('#current.0 uses color-mix with 0%', () => {
    const result = parser.process('#current.0');
    expect(result.output).toBe(
      'color-mix(in oklab, currentcolor 0%, transparent)',
    );
  });

  test('#current.$opacity uses color-mix with calc()', () => {
    const result = parser.process('#current.$opacity');
    expect(result.output).toBe(
      'color-mix(in oklab, currentcolor calc(var(--opacity) * 100%), transparent)',
    );
  });

  test('#current.$disabled uses color-mix with calc()', () => {
    const result = parser.process('#current.$disabled');
    expect(result.output).toBe(
      'color-mix(in oklab, currentcolor calc(var(--disabled) * 100%), transparent)',
    );
  });

  test('#current is classified as color', () => {
    const result = parser.process('#current 1x');
    expect(result.groups[0].colors).toEqual(['currentcolor']);
    expect(result.groups[0].values).toEqual(['8px']);
  });

  test('#current cannot be overridden by predefined tokens', () => {
    setGlobalPredefinedTokens({
      '#current': '#purple',
    });

    // Should still produce currentcolor, not var(--purple-color)
    const result = parser.process('#current');
    expect(result.output).toBe('currentcolor');
  });

  test('warning is logged when defining token with bare #current value', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
      /* noop */
    });

    setGlobalPredefinedTokens({
      '#my-color': '#current',
    });

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Using #current to define color token'),
    );

    // Token should be skipped
    const tokens = getGlobalPredefinedTokens();
    expect(tokens?.['#my-color']).toBeUndefined();

    warnSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  test('a color as the channels of a color function has a warning', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
      /* noop */
    });

    for (const value of ['rgb(#a / .5)', 'hsl(#a)', 'rgba(#a.3, .5)']) {
      parser.process(value);
      expect(warnSpy).toHaveBeenLastCalledWith(
        `[Tasty] "${value}": the browser can't read a color as the channels ` +
          'of another one. Write "#a.5" for an opacity, and ' +
          '"rgb(from #a r g b)" for the channels.',
      );
    }
    warnSpy.mockClear();

    // A `$name` can hold the channels, and these functions take colors.
    for (const value of [
      'rgb($a / .5)',
      'rgb(from #a r g b / .5)',
      'color-mix(in srgb, #a, #b)',
      'light-dark(#a, #b)',
      'contrast-color(#a)',
    ]) {
      parser.process(value);
    }
    expect(warnSpy).not.toHaveBeenCalled();

    warnSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  test('a stable fraction in minmax() has a warning', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
      /* noop */
    });

    parser.process('repeat(auto-fill, minmax(32x, 1.5sf))');
    expect(warnSpy.mock.calls).toEqual([
      [
        '[Tasty] "minmax(32x, 1.5sf)": "sf" is a minmax() too, and no browser ' +
          'reads one in another. Write "fr".',
      ],
    ]);
    warnSpy.mockClear();

    parser.process('repeat(2, 1sf) minmax(32x, 1fr) 2sf');
    expect(warnSpy).not.toHaveBeenCalled();

    warnSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  test('#current with opacity is allowed in predefined tokens', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
      /* noop */
    });

    setGlobalPredefinedTokens({
      '#my-color': '#current.5',
    });

    // No warning should be logged
    expect(warnSpy).not.toHaveBeenCalled();

    // Token should be added
    const tokens = getGlobalPredefinedTokens();
    expect(tokens?.['#my-color']).toBe('#current.5');

    // Using the token should produce color-mix
    const result = parser.process('#my-color');
    expect(result.output).toBe(
      'color-mix(in oklab, currentcolor 50%, transparent)',
    );

    warnSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  test('#current-theme is allowed (not confused with #current)', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
      /* noop */
    });

    setGlobalPredefinedTokens({
      '#current-theme': '#purple',
      '#accent': '#current-theme',
    });

    // No warning should be logged - #current-theme is a valid token name
    expect(warnSpy).not.toHaveBeenCalled();

    // Both tokens should be added
    const tokens = getGlobalPredefinedTokens();
    expect(tokens?.['#current-theme']).toBe('#purple');
    expect(tokens?.['#accent']).toBe('#current-theme');

    warnSpy.mockRestore();
    vi.unstubAllEnvs();
  });
});

describe('Token opacity suffix', () => {
  test('applies opacity to the color variable, not its components', () => {
    // The token can hold anything a `<color>` can be — a `color-mix()`, a
    // `light-dark()`, or a value written straight into `--purple-color` by CSS
    // Tasty never saw — so the alpha goes onto the colour itself.
    const result = parser.process('#purple.5');

    expect(result.output).toBe(
      'color-mix(in oklab, var(--purple-color) 50%, transparent)',
    );
    expect(result.groups[0].colors).toEqual([result.output]);
  });

  test('a two-digit suffix is a fraction of a percent point', () => {
    expect(parser.process('#purple.05').output).toBe(
      'color-mix(in oklab, var(--purple-color) 5%, transparent)',
    );
  });

  test('a zero suffix is fully transparent', () => {
    expect(parser.process('#purple.0').output).toBe(
      'color-mix(in oklab, var(--purple-color) 0%, transparent)',
    );
  });

  test('a custom property suffix is scaled to a percentage', () => {
    // A mix percentage cannot be a `<number>`, so the property has to hold a
    // unitless number, which `100%` scales.
    expect(parser.process('#purple.$fade').output).toBe(
      'color-mix(in oklab, var(--purple-color) calc(var(--fade) * 100%), transparent)',
    );
  });

  test('the authored digits are shifted, not multiplied', () => {
    // `.07` must not arrive as `7.000000000000001%`.
    expect(parser.process('#purple.07').output).toBe(
      'color-mix(in oklab, var(--purple-color) 7%, transparent)',
    );
    expect(parser.process('#purple.29').output).toBe(
      'color-mix(in oklab, var(--purple-color) 29%, transparent)',
    );
    expect(parser.process('#purple.075').output).toBe(
      'color-mix(in oklab, var(--purple-color) 7.5%, transparent)',
    );
    expect(parser.process('#purple.100').output).toBe(
      'color-mix(in oklab, var(--purple-color) 10%, transparent)',
    );
  });

  test('a hex token keeps its literal fallback under the fade', () => {
    expect(parser.process('#ff8040.5').output).toBe(
      'color-mix(in oklab, var(--ff8040-color, #ff8040) 50%, transparent)',
    );
  });

  test('the space is always oklab', () => {
    // Unbounded, so a wide-gamut token is not clamped, and rectangular, so there
    // is no hue to interpolate against `transparent`. Nothing configures it.
    expect(parser.process('#wide-token.5').output).toBe(
      'color-mix(in oklab, var(--wide-token-color) 50%, transparent)',
    );
  });
});

describe('Modern color functions', () => {
  // Import inline to avoid circular dependency issues at module load time
  let setGlobalPredefinedTokens: (tokens: Record<string, string>) => void;
  let resetGlobalPredefinedTokens: () => void;

  beforeAll(async () => {
    const styles = await vi.importActual<any>('../utils/styles');
    setGlobalPredefinedTokens = styles.setGlobalPredefinedTokens;
    resetGlobalPredefinedTokens = styles.resetGlobalPredefinedTokens;
  });

  beforeEach(() => {
    resetGlobalPredefinedTokens();
  });

  afterEach(() => {
    resetGlobalPredefinedTokens();
  });

  test('color-mix() is a color and expands the tokens inside it', () => {
    const result = parser.process('color-mix(in oklab, #purple 50%, #red)');

    expect(result.groups[0].colors).toEqual([
      'color-mix(in oklab,var(--purple-color) 50%,var(--red-color))',
    ]);
  });

  test('light-dark() holding colors is a color', () => {
    const result = parser.process('light-dark(#light, #dark)');

    expect(result.groups[0].colors).toEqual([
      'light-dark(var(--light-color),var(--dark-color))',
    ]);
  });

  test('light-dark() holding CSS named colors is a color', () => {
    const result = parser.process('light-dark(white, rebeccapurple)');

    expect(result.groups[0].colors).toEqual([
      'light-dark(white,rebeccapurple)',
    ]);
  });

  test('light-dark() holding lengths stays a value', () => {
    // CSS lets light-dark() pick between values of any type, so bucketing it as
    // a color unconditionally would hide `padding: 'light-dark(1x, 2x)'` from
    // the padding handler.
    const result = parser.process('light-dark(1x, 2x)');

    expect(result.groups[0].values).toEqual(['light-dark(8px,16px)']);
    expect(result.groups[0].colors).toEqual([]);
  });

  test('contrast-color() is a color', () => {
    const result = parser.process('contrast-color(#purple)');

    expect(result.groups[0].colors).toEqual([
      'contrast-color(var(--purple-color))',
    ]);
  });

  test('color-contrast() is a color', () => {
    const result = parser.process('color-contrast(#purple vs #light, #dark)');

    expect(result.groups[0].colors).toEqual([
      'color-contrast(var(--purple-color) vs var(--light-color),var(--dark-color))',
    ]);
  });

  test('color() is a color', () => {
    const result = parser.process('color(display-p3 1 .5 0)');

    expect(result.groups[0].colors).toEqual(['color(display-p3 1 .5 0)']);
  });

  test('relative color syntax is a color and expands its origin token', () => {
    // Authored relative color syntax passes through; only the suffix avoids it.
    const result = parser.process('oklch(from #purple l c h / 50%)');

    expect(result.groups[0].colors).toEqual([
      'oklch(from var(--purple-color) l c h / 50%)',
    ]);
  });

  test('a color function nested in another one is expanded', () => {
    const result = parser.process(
      'color-mix(in oklab, light-dark(#light, #dark) 30%, #current)',
    );

    expect(result.groups[0].colors).toEqual([
      'color-mix(in oklab,light-dark(var(--light-color),var(--dark-color)) 30%,currentcolor)',
    ]);
  });

  test('opacity suffix on a color-mix() token wraps it in color-mix()', () => {
    // A derived color function has no alpha channel to write into, so the
    // `oklch(… / .5)` treatment used for channel functions cannot apply.
    setGlobalPredefinedTokens({
      '#mixed-brand': 'color-mix(in oklab, #purple 50%, #red)',
    });

    const result = parser.process('#mixed-brand.5');

    expect(result.output).toBe(
      'color-mix(in oklab, color-mix(in oklab,var(--purple-color) 50%,var(--red-color)) 50%, transparent)',
    );
    expect(result.groups[0].colors).toEqual([result.output]);
  });

  test('opacity suffix on a light-dark() token wraps it in color-mix()', () => {
    setGlobalPredefinedTokens({
      '#dual-theme': 'light-dark(#light, #dark)',
    });

    expect(parser.process('#dual-theme.05').output).toBe(
      'color-mix(in oklab, light-dark(var(--light-color),var(--dark-color)) 5%, transparent)',
    );
  });

  test('$prop opacity suffix on a derived color token', () => {
    setGlobalPredefinedTokens({
      '#dual-theme': 'light-dark(#light, #dark)',
    });

    expect(parser.process('#dual-theme.$disabled').output).toBe(
      'color-mix(in oklab, light-dark(var(--light-color),var(--dark-color)) calc(var(--disabled) * 100%), transparent)',
    );
  });

  test('opacity suffix on a color() token uses its alpha channel', () => {
    setGlobalPredefinedTokens({
      '#wide-gamut': 'color(display-p3 1 .5 0)',
    });

    expect(parser.process('#wide-gamut.5').output).toBe(
      'color(display-p3 1 .5 0 / .5)',
    );
  });
});

describe('Color keywords', () => {
  let setGlobalPredefinedTokens: (tokens: Record<string, string>) => void;
  let resetGlobalPredefinedTokens: () => void;

  beforeAll(async () => {
    const styles = await vi.importActual<any>('../utils/styles');
    setGlobalPredefinedTokens = styles.setGlobalPredefinedTokens;
    resetGlobalPredefinedTokens = styles.resetGlobalPredefinedTokens;
  });

  afterEach(() => {
    resetGlobalPredefinedTokens();
  });

  test.each(['red', 'rebeccapurple', 'Canvas', 'CanvasText', 'Highlight'])(
    '%s is a color',
    (keyword) => {
      const [group] = parser.process(`1bw ${keyword}`).groups;

      expect(group.colors).toEqual([keyword.toLowerCase()]);
      expect(group.mods).toEqual([]);
    },
  );

  test('the color of the focus ring is a color', () => {
    const [group] = parser.process('-webkit-focus-ring-color auto').groups;

    expect(group.colors).toEqual(['-webkit-focus-ring-color']);
    expect(group.values).toEqual(['auto']);
  });

  test('a deprecated system color is not a color keyword', () => {
    // `Menu`, `Window`, `Background`, … would collide with names authors pick.
    expect(parser.process('menu').groups[0].mods).toEqual(['menu']);
  });

  test.each([
    ['var(--accent, Highlight)', 'var(--accent, Highlight)'],
    ['($accent, Highlight)', 'var(--accent, Highlight)'],
    ['($accent, #purple)', 'var(--accent, var(--purple-color))'],
    ['var(--accent, #purple)', 'var(--accent, var(--purple-color))'],
    ['var(--accent, var(--other, red))', 'var(--accent, var(--other, red))'],
  ])('a reference with a color fallback is a color: %s', (input, color) => {
    expect(parser.process(input).groups[0].colors).toEqual([color]);
  });

  test.each(['var(--accent)', 'var(--accent, 2x)', 'var(--x, 1px solid red)'])(
    'a reference without a single color fallback stays a value: %s',
    (input) => {
      const [group] = parser.process(input).groups;

      expect(group.colors).toEqual([]);
      expect(group.values).toHaveLength(1);
    },
  );

  test('a token aliasing a color keyword resolves to the keyword', () => {
    setGlobalPredefinedTokens({ '#forced': 'Highlight' });

    expect(parser.process('#forced').groups[0].colors).toEqual(['highlight']);
  });

  test('a `($name, …)` fallback that is not one color stays a value', () => {
    expect(parser.process('($accent, 2x)').groups[0].values).toEqual([
      'var(--accent, 16px)',
    ]);
    expect(parser.process('($accent, 2x)').groups[0].colors).toEqual([]);
  });

  test('an opacity suffix on a token aliasing currentColor composes', () => {
    setGlobalPredefinedTokens({ '#ink': 'currentColor' });

    expect(parser.process('#ink.5').output).toBe(
      'color-mix(in oklab, currentcolor 50%, transparent)',
    );
  });

  test('an opacity suffix fades a token that only the browser can read', () => {
    // The parser keeps its results, so each value needs its own name.
    const tokens = {
      '#from-var': 'var(--brand)',
      '#from-if': 'if(style(--on): blue; else: red)',
      '#from-attr': 'attr(data-color type(<color>), red)',
      '#from-env': 'env(--brand, red)',
      '#from-call': '--tint(red)',
    };
    setGlobalPredefinedTokens(tokens);

    for (const [name, value] of Object.entries(tokens)) {
      expect(parser.process(`${name}.5`).groups[0].colors).toEqual([
        `color-mix(in oklab, ${value} 50%, transparent)`,
      ]);
    }
  });

  test('an opacity suffix fades a token aliasing a color keyword', () => {
    setGlobalPredefinedTokens({ '#forced': 'Highlight' });

    expect(parser.process('#forced.5').output).toBe(
      'color-mix(in oklab, highlight 50%, transparent)',
    );
  });
});

describe('Compound colors', () => {
  let setGlobalPredefinedTokens: (tokens: Record<string, string>) => void;
  let resetGlobalPredefinedTokens: () => void;

  beforeAll(async () => {
    const styles = await vi.importActual<any>('../utils/styles');
    setGlobalPredefinedTokens = styles.setGlobalPredefinedTokens;
    resetGlobalPredefinedTokens = styles.resetGlobalPredefinedTokens;
  });

  afterEach(() => {
    resetGlobalPredefinedTokens();
  });

  test('a layer is mixed over the base at its opacity, in sRGB', () => {
    const [group] = parser.process('#surface+#dark.04').groups;

    expect(group.output).toBe(
      'color-mix(in srgb, var(--dark-color) 4%, var(--surface-color))',
    );
    expect(group.colors).toEqual([group.output]);
  });

  test('layers stack left to right', () => {
    expect(parser.process('#surface+#accent.1+#dark.04').output).toBe(
      'color-mix(in srgb, var(--dark-color) 4%, ' +
        'color-mix(in srgb, var(--accent-color) 10%, var(--surface-color)))',
    );
  });

  test('a `$prop` opacity scales to a percentage', () => {
    expect(parser.process('#surface+#dark.$hover').output).toBe(
      'color-mix(in srgb, var(--dark-color) calc(var(--hover) * 100%), var(--surface-color))',
    );
  });

  test('a faded base is mixed as it is', () => {
    expect(parser.process('#surface.5+#dark.04').output).toBe(
      'color-mix(in srgb, var(--dark-color) 4%, ' +
        'color-mix(in oklab, var(--surface-color) 50%, transparent))',
    );
  });

  test('over a transparent base, a layer is its own fade', () => {
    expect(parser.process('#clear+#dark.04').output).toBe(
      parser.process('#dark.04').output,
    );
  });

  test.each(['#surface+#clear', '#surface+#clear.5', '#surface+#dark.0'])(
    '%s paints nothing over the base',
    (value) => {
      expect(parser.process(value).output).toBe('var(--surface-color)');
    },
  );

  test('`#current` and hex colors are operands like any token', () => {
    expect(parser.process('#current+#black.08').output).toBe(
      'color-mix(in srgb, var(--black-color) 8%, currentcolor)',
    );
    expect(parser.process('#fff+#000.1').output).toBe(
      'color-mix(in srgb, var(--000-color, #000) 10%, var(--fff-color, #fff))',
    );
  });

  test('fills the color slot of a multi-part value', () => {
    const [group] = parser.process('1bw solid #border+#dark.1').groups;

    expect(group.colors).toEqual([
      'color-mix(in srgb, var(--dark-color) 10%, var(--border-color))',
    ]);
    expect(group.mods).toEqual(['solid']);
  });

  test('works inside color functions and comma groups', () => {
    expect(
      parser.process('light-dark(#surface+#dark.1, #surface+#white.1)').output,
    ).toBe(
      // Color functions drop the spaces after their arguments' commas.
      'light-dark(color-mix(in srgb,var(--dark-color) 10%,var(--surface-color)),' +
        'color-mix(in srgb,var(--white-color) 10%,var(--surface-color)))',
    );
    expect(
      parser.process('#surface+#dark.04, #b').groups.map((g) => g.colors),
    ).toEqual([
      ['color-mix(in srgb, var(--dark-color) 4%, var(--surface-color))'],
      ['var(--b-color)'],
    ]);
  });

  test('replace tokens resolve before they are layered', () => {
    setGlobalPredefinedTokens({
      '#base': '#surface',
      '#solid': 'hsl(220 90% 50%)',
      '#invisible': 'transparent',
    });
    const fresh = new StyleParser();

    // The layer is the token's color with no alpha written into it; the
    // suffix is its opacity.
    expect(fresh.process('#base+#solid.1').output).toBe(
      'color-mix(in srgb, hsl(220 90% 50%) 10%, var(--surface-color))',
    );
    expect(fresh.process('#base+#invisible.5').output).toBe(
      'var(--surface-color)',
    );
  });

  test('a replace token holding a compound is faded as a whole', () => {
    setGlobalPredefinedTokens({
      '#hover': '#surface+#dark.04',
    });
    const fresh = new StyleParser();
    const compound =
      'color-mix(in srgb, var(--dark-color) 4%, var(--surface-color))';

    expect(fresh.process('#hover').output).toBe(compound);
    expect(fresh.process('#hover.5').output).toBe(
      `color-mix(in oklab, ${compound} 50%, transparent)`,
    );
  });

  test('token names fold case as they do alone', () => {
    expect(parser.process('#Surface+#Dark.04').output).toBe(
      parser.process('#surface+#dark.04').output,
    );
  });

  test.each(['#a+1x', '#a++#b.1', '#a+', '#surface+#dark.4x'])(
    '%s is not a compound and is dropped',
    (value) => {
      const [group] = new StyleParser().process(`1px solid ${value}`).groups;

      expect(group.output).toBe('1px solid');
      expect(group.colors).toEqual([]);
    },
  );

  test('a layer whose token is fully transparent paints nothing', () => {
    setGlobalPredefinedTokens({
      '#ghost': 'rgb(0 0 0 / 0)',
      '#gone': '#dark.0',
      '#legacy': 'rgba(0, 0, 0, 0)',
      '#none': 'rgb(0 0 0 / none)',
    });
    const fresh = new StyleParser();

    for (const layer of ['#legacy', '#none']) {
      expect(fresh.process(`#surface+${layer}.5`).output).toBe(
        'var(--surface-color)',
      );
    }

    expect(fresh.process('#surface+#ghost.5').output).toBe(
      'var(--surface-color)',
    );
    expect(fresh.process('#surface+#gone.5').output).toBe(
      'var(--surface-color)',
    );
  });

  test('a replace token holding a malformed compound is dropped when faded', () => {
    setGlobalPredefinedTokens({ '#bad': '#a+1x' });

    expect(new StyleParser().process('1px solid #bad.5').output).toBe(
      '1px solid',
    );
  });

  test('a token holding a color function is layered as that color', () => {
    setGlobalPredefinedTokens({
      '#red': 'rgb(255 0 0)',
    });

    expect(new StyleParser().process('#surface+#red.5').output).toBe(
      'color-mix(in srgb, rgb(255 0 0) 50%, var(--surface-color))',
    );
  });

  describe('diagnostics', () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(async () => {
      const { resetStyleWarnings } =
        await vi.importActual<any>('../utils/warnings');
      resetStyleWarnings();
      warn = vi.spyOn(console, 'warn').mockImplementation(() => {
        /* noop */
      });
    });

    afterEach(() => {
      warn.mockRestore();
      vi.unstubAllEnvs();
    });

    test('a layer without opacity covers the base, with a warning', () => {
      vi.stubEnv('NODE_ENV', 'development');

      expect(new StyleParser().process('#surface+#dark').output).toBe(
        'var(--dark-color)',
      );
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        '[Tasty] "#surface+#dark" is just "#dark": a layer without an opacity ' +
          'covers everything before it. If "#dark" is solid, give it an ' +
          'opacity, such as "#dark.04". If it is partly transparent, it can\'t ' +
          'be a layer: paint it over the `fill` with ' +
          '`image: "linear-gradient(#dark, #dark)"`.',
      );
    });

    test.each(['#a + #b.1', '#a +#b.1', '#a+ #b.1'])(
      '`%s` warns with the joined form',
      (value) => {
        vi.stubEnv('NODE_ENV', 'development');

        new StyleParser().process(`1bw ${value}`);

        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining('Write "1bw #a+#b.1"'),
        );
      },
    );

    test('the joined form leaves other `+` signs alone', () => {
      vi.stubEnv('NODE_ENV', 'development');

      new StyleParser().process('0 0 calc(1x + 2px) #surface + #dark.1');

      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('Write "0 0 calc(1x + 2px) #surface+#dark.1"'),
      );
    });

    test.each(['calc(1x + 2px) #dark', 'url(a.svg#x) + 1x'])(
      '`%s` joins no colors and is silent',
      (value) => {
        vi.stubEnv('NODE_ENV', 'development');

        new StyleParser().process(value);

        expect(warn).not.toHaveBeenCalled();
      },
    );

    test('a layer with opacity is silent', () => {
      vi.stubEnv('NODE_ENV', 'development');

      new StyleParser().process('#surface+#dark.04+#clear');

      expect(warn).not.toHaveBeenCalled();
    });
  });
});

describe('what CSS leaves out between separators', () => {
  const parse = (value: string) =>
    new StyleParser({ units: { x: '8px' } }).process(value);

  test.each([
    // Without the comma, the property has no value when `--x` has none.
    ['var(--x,) 1x', 'var(--x,) 8px'],
    ['var(--x, )', 'var(--x,)'],
    ['env(x,)', 'env(x,)'],
    // No browser reads this comma, so nothing is lost without it.
    ['linear-gradient(red, 1x,)', 'linear-gradient(red, 8px)'],
  ])('an empty fallback: %s', (value, expected) => {
    expect(parse(value).output).toBe(expected);
  });

  test('a part between two slashes', () => {
    const { output, groups } = parse('url(a) 30 / / 1x');

    expect(output).toBe('url(a) 30 /  / 8px');
    expect(groups[0].parts.map((part) => part.output)).toEqual([
      'url(a) 30',
      '',
      '8px',
    ]);
    expect(groups[0].all).toEqual(['url(a) 30', '8px']);
  });
});

describe('a value with a broken token', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    const { resetStyleWarnings } =
      await vi.importActual<any>('../utils/warnings');
    resetStyleWarnings();
    vi.stubEnv('NODE_ENV', 'development');
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {
      /* noop */
    });
  });

  afterEach(() => {
    warn.mockRestore();
    vi.unstubAllEnvs();
  });

  const units = { x: '8px' };
  const functions = { own: () => '1px' };
  const parse = (value: string) =>
    new StyleParser({ units, functions }).process(value);

  test.each([
    '-$gap',
    '$gap/2',
    '$gap*2',
    '$x.5',
    '$-x',
    '$',
    '$$name.5',
    '$name(1x)',
    '-$name(1x)',
    '(1x + 2px)*$gap',
    '$gap:2x',
  ])('a `$` that is no name of a property: %s', (value) => {
    expect(parse(`1x ${value} left`)).toMatchObject({
      output: '',
      groups: [{ input: `1x ${value} left`, all: [], parts: [{ all: [] }] }],
    });
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      `[Tasty] "${value}" is ignored: nothing can join a "$name". Write math ` +
        'in parentheses, with spaces, such as "($gap / 2)" or "(-1 * $gap)".',
    );
  });

  test.each([
    ['2x;', '";" stands only in quotes or in parentheses'],
    ['red;color:blue', '";" stands only in quotes or in parentheses'],
    ['{2x}', '"{" stands only in quotes'],
    ['calc({2x})', '"{" stands only in quotes'],
    ['red}', '"}" stands only in quotes or in parentheses'],
    ['var(--a);', '";" stands only in quotes or in parentheses'],
    ['"a"b;', '";" stands only in quotes or in parentheses'],
    ['"a"}b{"c"', '"}" stands only in quotes or in parentheses'],
    ['url(a.png)}b{c:d}', '"}" stands only in quotes or in parentheses'],
    ['url("a.png");b:url(c)', '";" stands only in quotes or in parentheses'],
  ])('a sign that would end the rule or start one: %s', (value, problem) => {
    expect(parse(`1x ${value}`).output).toBe('');
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      `[Tasty] "${value}" is ignored: a ${problem}.`,
    );
  });

  test('`##` calls no function', () => {
    expect(parse('1x ##fn(1x)').output).toBe('');
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      '[Tasty] "##fn(1x)" is ignored: "##" only names the property of a ' +
        'color, such as "##accent". Call a CSS function as "$$name()".',
    );
  });

  test.each([
    ['calc($gap/2 + 1x)', '$gap/2'],
    ['($gap/2 + 1x)', '$gap/2'],
    ['($a, $gap/2)', '$gap/2'],
    ['(#a, $gap/2)', '$gap/2'],
    ['$$fn(1x, $gap/2)', '$gap/2'],
    ['rgb($r.5 0 0)', '$r.5'],
    ['linear-gradient(#a/50, #b)', '#a/50'],
    ['minmax(1x, calc(-$gap))', '-$gap'],
    ['if(media(print): -$gap; else: 1x)', '-$gap'],
    // Next to another token, a color is just left out: not in a function.
    ['linear-gradient(#a/50 10%, #b)', '#a/50'],
    ['color-mix(in srgb, white+#b 50%, #c)', 'white+#b'],
    ['drop-shadow(0 0 1x #a/50)', '#a/50'],
    ['$$fn(#a/50 1x)', '#a/50'],
    ['own(#a/50 1x)', '#a/50'],
    ['($a, 1px solid #a/50)', '#a/50'],
  ])('breaks what is around it: %s', (value, broken) => {
    expect(parse(`2x ${value}`).output).toBe('');
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(`"${broken}" is ignored`),
    );
  });

  test('empties only its own group', () => {
    const { output, groups } = parse('1x, -$gap top, 2x');

    expect(groups.map((group) => group.output)).toEqual(['8px', '', '16px']);
    // One CSS value can't miss an item of its list.
    expect(output).toBe('');
  });

  test('a dropped color leaves a group that still has a value', () => {
    expect(parse('1x solid #a/50').output).toBe('8px solid');
    expect(parse('solid #a/50').output).toBe('');
    expect(parse('1x, #a/50').groups).toHaveLength(2);

    const parser = new StyleParser({ units });
    expect(parser.process('fn(1x #a/50)').output).toBe('');
    expect(parser.process('1x #a/50').output).toBe('8px');
  });

  test.each([
    ['"$a; {b}"', '"$a; {b}"'],
    ['counter(n)"; "', 'counter(n)"; "'],
    ['url(data:image/svg+xml;utf8,{$a})', 'url(data:image/svg+xml;utf8,{$a})'],
    ['fn(url(data:a;b))', 'fn(url(data:a;b))'],
    [
      'if(style(--a: "b;c"): 2x; media(print): url(d;e); else: $gap)',
      'if(style(--a: "b;c"): 16px; media(print): url(d;e); else: var(--gap))',
    ],
    ['calc(1px * if(style(--a: 1): 2; else: 3))', null],
    ['[full-start] 1x', '[full-start] 8px'],
    ['a/b', 'a/b'],
    // `x` is a unit of the resolution there, and of a length elsewhere.
    ['image-set(url(a) 1x, url(b) 1.5x)', null],
    ['-webkit-image-set(url(a.png) type("image/png") 2x)', null],
    [
      'image-set(linear-gradient(#a 1x, red) 2x) 2x',
      'image-set(linear-gradient(var(--a-color) 8px, red) 2x) 16px',
    ],
    ['-webkit-fill-available', null],
  ])('`%s` is valid', (value, output) => {
    expect(parse(value).output).toBe(output ?? value);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('math without spaces or parentheses', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    const { resetStyleWarnings } =
      await vi.importActual<any>('../utils/warnings');
    resetStyleWarnings();
    vi.stubEnv('NODE_ENV', 'development');
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {
      /* noop */
    });
  });

  afterEach(() => {
    warn.mockRestore();
    vi.unstubAllEnvs();
  });

  test.each([
    ['(1x+2x)', '(1x + 2x)'],
    ['(100%-2x)', '(100% - 2x)'],
    ['(1x +2x)', '(1x + 2x)'],
    ['(1x/2)', '(1x / 2)'],
    ['min(1x+2px, 3x)', 'min(1x + 2px, 3x)'],
    ['calc(1x+2x)', 'calc(1x + 2x)'],
    ['-(1x)', '(-1 * (1x))'],
    ['100%-(1x)', '(100% - (1x))'],
    ['translate(1x+2x)', 'translate((1x + 2x))'],
  ])('%s warns with the right form', (value, right) => {
    new StyleParser({ units: { x: '8px' } }).process(value);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      `[Tasty] "${value}": write math in parentheses, with a sign between ` +
        `two values and spaces around it: "${right}".`,
    );

    warn.mockClear();
    new StyleParser({ units: { x: '8px' } }).process(right);
    expect(warn).not.toHaveBeenCalled();
  });

  test.each([
    ['calc(100%/3)', 'calc(100%/3)'],
    ['calc(10px*2)', 'calc(10px*2)'],
    ['calc(1e-3*10px)', 'calc(1e-3*10px)'],
    ['calc(var(--a-1-2)*2)', 'calc(var(--a-1-2)*2)'],
    ['calc(var(--a)*var(--b))', 'calc(var(--a)*var(--b))'],
    ['calc((1px + 2px)*(3 + 1))', 'calc((1px + 2px)*(3 + 1))'],
    ['(1x + -2x)', 'calc(8px + -16px)'],
    ['if(style(--a: 1-2): 1px; else: 2px)', undefined],
    ['if(supports(selector(li:nth-child(2n+1))): 1px)', undefined],
    ['[a-1] repeat(2, 1fr) [b-2]', undefined],
  ])('%s is valid', (value, output) => {
    expect(new StyleParser({ units: { x: '8px' } }).process(value).output).toBe(
      output ?? value,
    );
    expect(warn).not.toHaveBeenCalled();
  });

  test('a missing `)`', () => {
    expect(new StyleParser().process('rgb(').output).toBe('');
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      '[Tasty] "rgb(" is ignored: a ")" is missing.',
    );
  });

  // Each one would take the CSS after it into the value.
  test.each([
    [`it's`, 'a quote is not closed on its line'],
    ['"→', 'a quote is not closed on its line'],
    ['"a\\"', 'a quote is not closed on its line'],
    ['"a\nb"', 'a quote is not closed on its line'],
    ['"a\rb"', 'a quote is not closed on its line'],
    [`url(it's.png)`, 'write the address in quotes, as in url("a.png")'],
    ['url(a"b)c")', 'write the address in quotes, as in url("a.png")'],
    ['url(a', 'a ")" is missing'],
    ['[full-start 1fr', 'a "]" is missing'],
    ['rgb(0 0 [0)', 'a "]" is missing'],
    ['/*', 'a "*/" is missing'],
    ['calc(1px /*)', 'a "*/" is missing'],
    ['1px\\', 'a "\\" needs a sign after it'],
    ['calc(1px\\\n)', 'a "\\" needs a sign after it'],
  ])('%s is not closed', (value, problem) => {
    expect(new StyleParser().process(value).output).toBe('');
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      `[Tasty] "${value}" is ignored: ${problem}.`,
    );
  });

  test.each([
    String.raw`"it's" 'a "b"' "a\"b"`,
    String.raw`Bob\'s Exo\ 2, a\(b`,
    '"a\\\nb"',
    '[a "(" b] 1fr [c]',
    'url(a/*b.png)',
    'a"]"',
  ])('%s is closed', (value) => {
    expect(new StyleParser().process(value).output).toBe(value);
    expect(warn).not.toHaveBeenCalled();
  });

  test('drops a value that is nested too deep for the stack', () => {
    const nest = (depth: number) =>
      new StyleParser().process('('.repeat(depth) + '1px' + ')'.repeat(depth))
        .output;

    expect(nest(50)).toContain('1px');
    expect(nest(5000)).toBe('');
  });

  // It took half a minute, in which a server answers nobody.
  test('drops a very long value of signs at once', () => {
    const value = `(${'$'.repeat(150_000)})`;
    expect(new StyleParser().process(value).output).toBe('');
  });

  test('takes nothing that each object has for a function or a unit', () => {
    const parser = new StyleParser();
    parser.setFunctions({});
    parser.setUnits({});

    for (const value of ['constructor(1px)', '__proto__(1px)', '2constructor'])
      expect(parser.process(value).output).toBe(value);
  });

  test('reads what is in parentheses by itself, whatever came before it', () => {
    const parser = new StyleParser();
    parser.process('\x00255 0 0');

    expect(parser.process('rgb(255 0 0)').output).toBe('rgb(255 0 0)');
    expect(parser.process('\x00255 0 0').output).toBe('\x00255 0 0');
  });

  test('keeps what is in brackets, and an escaped space, comma and quote in one token', () => {
    const { groups } = new StyleParser().process(
      String.raw`a\ b c\,d\"e [a, b], f\(g h`,
    );

    expect(groups.map((group) => group.all)).toEqual([
      [String.raw`a\ b`, String.raw`c\,d\"e`, '[a, b]'],
      [String.raw`f\(g`, 'h'],
    ]);
  });
});

describe('broken color values', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    const { resetStyleWarnings } =
      await vi.importActual<any>('../utils/warnings');
    resetStyleWarnings();
    vi.stubEnv('NODE_ENV', 'development');
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {
      /* noop */
    });
  });

  afterEach(() => {
    warn.mockRestore();
    vi.unstubAllEnvs();
  });

  /** The value gives no CSS, and one warning that starts with it. */
  function expectDropped(value: string, reason: string) {
    // A parser without the cache of the other tests.
    expect(new StyleParser().process(value).output).toBe('');
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(`"${value}" is ignored: ${reason}`),
    );
  }

  test.each([
    '#a+1x',
    '#a+#b.4%',
    '#a+#b#c.04',
    'rgb(255 255 255)+#b.04',
    'white+#b.04',
    '$x-color+#b.04',
    '(#a, #c)+#b.04',
    'light-dark(#a+#b.1, #c)+#b.04',
    '+#b.04',
  ])('a `+` next to anything but a color token: %s', (value) => {
    expectDropped(value, 'every part joined by "+" must be a color token');
  });

  test('a `+` inside a gradient is reported as well', () => {
    new StyleParser().process('linear-gradient(rgb(1 2 3)+#b.04, #a)');

    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('"rgb(1 2 3)+#b.04" is ignored'),
    );
  });

  test('a `#` without a name', () => {
    expectDropped('#', '');
  });

  test.each([
    '(#a+#b.04, #c)',
    '(#a.5, #c)',
    '(rgb(1 2 3), #c)',
    '(#a)',
    '(#a+#b.04).5',
    '(#a, #b).5',
    '($a, #b).5',
  ])('a color in parentheses that is not a fallback: %s', (value) => {
    expectDropped(value, 'parentheses around a color are only for a fallback');
  });

  test.each([
    '#a#b.25',
    '#a/50',
    '#a*#b.04',
    '#b.4%',
    '#b.1.5',
    '#b.',
    '#current.5%',
    '##a.5',
  ])('a `#` value that is not a token: %s', (value) => {
    expectDropped(value, 'it is not a color token');
  });

  test('a slash next to a `#` value', () => {
    new StyleParser().process('2ow #a/1x');
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^\[Tasty\] "#a\/1x" is .* A slash needs spaces/),
    );
  });

  test.each([
    ['(100% - 2x)', 'calc(100% - 2x)'],
    ['($a * -1)', 'calc(var(--a) * -1)'],
    // A name that ends with `-color` can also hold a number.
    ['($a-color * 2)', 'calc(var(--a-color) * 2)'],
    ['(var(--a-color) * 2)', 'calc(var(--a-color) * 2)'],
    [
      '(var(--a-color, $b-color) * 2)',
      'calc(var(--a-color, var(--b-color)) * 2)',
    ],
    ['url(a+#b.png)', 'url(a+#b.png)'],
    [String.raw`url(a\)+#b.png)`, String.raw`url(a\)+#b.png)`],
    ['"+#b (#a.5)"', '"+#b (#a.5)"'],
    [`"(" '(' 1px`, `"(" '(' 1px`],
    ['counter(n)"+#b"', 'counter(n)"+#b"'],
    [String.raw`"\\" "a +#b c"`, String.raw`"\\" "a +#b c"`],
    ['counter(n)"."counter(m)', 'counter(n)"."counter(m)'],
    ['"(#a"counter(n)', '"(#a"counter(n)'],
    ['+1x', '+1x'],
    ['--fn(#a)', '--fn(var(--a-color))'],
    ['##name', '--name-color'],
    ['#имя', 'var(--имя-color)'],
    [String.raw`#w-1\/2`, String.raw`var(--w-1\/2-color)`],
    ['(#a, (#b, #c))', 'var(--a-color, var(--b-color, var(--c-color)))'],
    [
      '(#a, #b+#c.04)',
      'var(--a-color, color-mix(in srgb, var(--c-color) 4%, var(--b-color)))',
    ],
  ])('`%s` is valid', (value, output) => {
    expect(new StyleParser().process(value).output).toBe(output);
    expect(warn).not.toHaveBeenCalled();
  });

  test.each(['my_x', 'имя'])('a name with every form: %s', (name) => {
    const color = `var(--${name}-color)`;
    const parse = (value: string) => new StyleParser().process(value).output;

    expect(parse(`#${name}.5`)).toBe(
      `color-mix(in oklab, ${color} 50%, transparent)`,
    );
    expect(parse(`#${name}+#${name}.5`)).toBe(
      `color-mix(in srgb, ${color} 50%, ${color})`,
    );
    expect(parse(`(#${name}, #b)`)).toBe(
      `var(--${name}-color, var(--b-color))`,
    );
    expect(warn).not.toHaveBeenCalled();
  });

  test('a fallback can have spaces and line breaks', () => {
    const value = `(
      #a,
      light-dark(
        #b,
        #c
      )
    )`;

    expect(new StyleParser().process(value).output).toBe(
      'var(--a-color, light-dark(var(--b-color),var(--c-color)))',
    );
    expect(new StyleParser().process('( $a, 1px )').output).toBe(
      'var(--a, 1px)',
    );
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('an opacity on a replace token', () => {
  let setGlobalPredefinedTokens: (tokens: Record<string, string>) => void;
  let resetGlobalPredefinedTokens: () => void;

  beforeAll(async () => {
    const styles = await vi.importActual<any>('../utils/styles');
    setGlobalPredefinedTokens = styles.setGlobalPredefinedTokens;
    resetGlobalPredefinedTokens = styles.resetGlobalPredefinedTokens;
  });

  afterEach(() => {
    resetGlobalPredefinedTokens();
  });

  /** The CSS of `value` where the token `#o` holds `held`. */
  function parseWith(held: string, value: string) {
    setGlobalPredefinedTokens({
      '#o': held,
      '#solid': 'rgb(1 2 3)',
      '#glass': 'rgb(1 2 3 / .8)',
    });
    return new StyleParser().process(value).output;
  }

  const fade = (color: string) =>
    `color-mix(in oklab, ${color} 50%, transparent)`;

  test.each([
    ['#b.5', fade('var(--b-color)')],
    ['var(--x-color)', 'var(--x-color)'],
    ['$x-color', 'var(--x-color)'],
    ['(#nope, #b)', 'var(--nope-color, var(--b-color))'],
    ['var(--x, #b)', 'var(--x, var(--b-color))'],
  ])('fades the whole color that it holds: %s', (held, color) => {
    expect(parseWith(held, '#o.5')).toBe(fade(color));
    expect(parseWith(held, '#o.5+#c.25')).toBe(
      `color-mix(in srgb, var(--c-color) 25%, ${fade(color)})`,
    );
  });

  // The name says that it is a color, which `var(--brand)` alone doesn't.
  test.each([
    ['var(--brand)', 'var(--brand)'],
    ['light-dark(var(--a), var(--b))', 'light-dark(var(--a),var(--b))'],
    ['attr(data-a type(<color>))', 'attr(data-a type(<color>))'],
    ['$$tint(#b)', '--tint(var(--b-color))'],
  ])('takes a reference of any name for a color: %s', (held, color) => {
    setGlobalPredefinedTokens({ '#o': held });
    const parse = (value: string) => new StyleParser().process(value).groups[0];

    expect(parse('#o').colors).toEqual([color]);
    expect(parse('#o.5').colors).toEqual([fade(color)]);
    expect(parse('#a+#o.5').colors).toEqual([
      `color-mix(in srgb, ${color} 50%, var(--a-color))`,
    ]);
    // It can still hold a length, as in `padding: '#o'`.
    expect(parse('#o').values).toEqual([color]);
    expect(parse('(#o * 2)').values).toEqual([`calc(${color} * 2)`]);
  });

  test('goes to the token that it is another name of', () => {
    expect(parseWith('#b', '#o.5')).toBe(fade('var(--b-color)'));
    expect(parseWith('#solid', '#o.5')).toBe('rgb(1 2 3 / .5)');
    // A suffix replaces the alpha of a function, also through another name.
    expect(parseWith('#glass', '#o.5')).toBe('rgb(1 2 3 / .5)');
  });

  test.each(['transparent', '#clear', '#b.0'])(
    'leaves a transparent color as it is: %s',
    (held) => {
      expect(parseWith(held, '#o.5')).toBe('transparent');
    },
  );
});

describe('what a replace token or a unit stands for', () => {
  let styles: any;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeAll(async () => {
    styles = await vi.importActual<any>('../utils/styles');
  });

  beforeEach(async () => {
    const { resetStyleWarnings } =
      await vi.importActual<any>('../utils/warnings');
    resetStyleWarnings();
    vi.stubEnv('NODE_ENV', 'development');
    warn = vi.spyOn(console, 'warn').mockReturnValue(undefined);
  });

  afterEach(() => {
    styles.resetGlobalPredefinedTokens();
    vi.unstubAllEnvs();
    warn.mockRestore();
  });

  /** What the value gives when the names of `tokens` stand for their text. */
  function read(value: string, tokens: Record<string, string>) {
    styles.setGlobalPredefinedTokens(tokens);
    return new StyleParser({
      units: { x: '8px', bw: 'var(--border-width)' },
    }).process(value);
  }

  const parts = ({ groups }: ReturnType<typeof read>) =>
    groups.map(({ colors, values, mods, all, parts }) => ({
      colors,
      values,
      mods,
      all,
      parts: parts.map((part) => part.output),
    }));

  test.each([
    ['1x 2x', '8px 16px'],
    ['0 0 0 1bw #focus', '0 0 0 var(--border-width) var(--focus-color)'],
    ['1x, 2x top', '8px, 16px top'],
    ['a / 2x', 'a / 16px'],
    ['1x /* a, b */ 2x', '8px 16px'],
    ['1X #Focus', '8px var(--focus-color)'],
  ])('reads each part of a token: %s', (held, css) => {
    const result = read('$t', { $t: held });

    expect(result.output).toBe(css);
    // The groups are those of the same text without the token.
    expect(parts(result)).toEqual(parts(read(held, {})));
    expect(warn).not.toHaveBeenCalled();
  });

  test('puts the parts among those around the token', () => {
    const tokens = { $pad: '1x 2x', $list: 'a, b', $deep: '$pad 3x' };

    expect(read('$pad 3x, $list c', tokens).output).toBe(
      '8px 16px 24px, a, b c',
    );
    expect(read('$deep', tokens).groups[0].values).toEqual([
      '8px',
      '16px',
      '24px',
    ]);
    expect(read('max($list)', tokens).output).toBe('max(a, b)');
  });

  test('reads a unit made of tokens and other units', () => {
    const units = {
      x: '8px',
      gap: '$gap',
      sum: '(1x + 2px)',
      twice: '2x',
      fn: (n: number) => `${n}x`,
      pair: (n: number) => `max(${n}twice, 1gap)`,
    };
    const css = (value: string) => new StyleParser({ units }).process(value);

    expect(css('1gap').output).toBe('var(--gap)');
    expect(css('2gap').output).toBe('calc(2 * var(--gap))');
    expect(css('2sum').output).toBe('calc(2 * calc(8px + 2px))');
    expect(css('2twice').output).toBe('32px');
    expect(css('2fn').output).toBe('16px');
    expect(css('2pair').output).toBe('max(32px, var(--gap))');
    expect(warn).not.toHaveBeenCalled();
  });

  test.each([
    ['$a', { $a: '$a' }, '$a'],
    ['#a', { '#a': '#b', '#b': '#a' }, '#a'],
    ['#a.5', { '#a': '#b', '#b': '#a' }, '#a.5'],
    ['calc($a + 1px)', { $a: '($b * 2)', $b: 'max($a, 1px)' }, '$a'],
  ])('ignores a token that stands for itself: %s', (value, tokens, name) => {
    expect(read(value, tokens as any).output).toBe('');
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(
        `"${name}" is ignored: a replace token can't stand for itself`,
      ),
    );
  });

  // An app can change a unit of CSS, or scale it.
  test.each([
    ['2fr', 'minmax(0, 2fr)'],
    ['16px', 'calc(19.2px * var(--zoom))'],
    ['1x', 'calc(9.6px * var(--zoom))'],
    ['2rem', '2.5rem'],
    // Units that stand for each other end in one of CSS too.
    ['1a', '2a'],
  ])(
    'reads a unit in its own definition as the one of CSS: %s',
    (value, css) => {
      const own = new StyleParser({
        units: {
          x: '8px',
          fr: (n) => `minmax(0, ${n}fr)`,
          px: (n) => `(${n * 1.2}px * $zoom)`,
          rem: '1.25rem',
          a: '1b',
          b: '2a',
        },
      });

      expect(own.process(value).output).toBe(css);
      // The units in it are read again in another place.
      expect(own.process(`max(0, ${value})`).output).toBe(`max(0, ${css})`);
      expect(own.process(`minmax(0, ${value})`).output).toBe(
        `minmax(0, ${css})`,
      );
      expect(warn).not.toHaveBeenCalled();
    },
  );

  test('takes a name twice when it is not inside itself', () => {
    expect(read('$a $a max($a, $b)', { $a: '1x', $b: '$a' }).output).toBe(
      '8px 8px max(8px, 8px)',
    );
    expect(warn).not.toHaveBeenCalled();
  });

  test.each([
    ['rgb(0 0 0, .5)', 'rgb(0 0 0 / .3)'],
    ['rgb(var(--rgb), .5)', 'rgb(var(--rgb) / .3)'],
    ['rgb(0, 0, 0, .5)', 'rgb(0 0 0 / .3)'],
    ['hsl(1, 2%, 3%, 50%)', 'hsl(1 2% 3% / .3)'],
    ['rgb(min(1, 2), 3, 4, max(.1, .2))', 'rgb(min(1, 2) 3 4 / .3)'],
    ['rgb(from #x r g b / .5)', 'rgb(from var(--x-color) r g b / .3)'],
  ])('replaces the alpha of %s', (held, css) => {
    expect(read('#c.3', { '#c': held }).output).toBe(css);
  });
});

test('calls a function once, with groups of its own', () => {
  const seen: StyleDetails[][] = [];
  const own = new StyleParser({
    functions: {
      pick(groups) {
        seen.push(groups);
        // Changing them doesn't reach the next call.
        const first = groups[0].values.shift();
        return `max(${first}, 0px)`;
      },
    },
    units: { x: '8px' },
  });

  expect(own.process('pick(1x 2x)').output).toBe('max(8px, 0px)');
  expect(own.process('pick(1x 2x) 1x').output).toBe('max(8px, 0px) 8px');
  expect(own.process('(1x 2x)').output).toBe('calc(8px 16px)');
  expect(seen).toHaveLength(2);
});

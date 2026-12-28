import { parseColor } from './styles';

describe('parseColor with a faded color', () => {
  it('reads the name and the opacity through the fade', () => {
    // `#purple.5` parses to a `color-mix()` of `var(--purple-color)`. The whole
    // thing is the color, but the name and the opacity are its parts.
    const parsed = parseColor('#purple.5');

    expect(parsed.color).toBe(
      'color-mix(in oklab, var(--purple-color) 50%, transparent)',
    );
    expect(parsed.name).toBe('purple');
    expect(parsed.opacity).toBe(50);
  });

  it('reports no opacity for a dynamic alpha', () => {
    const parsed = parseColor('#purple.$fade');

    expect(parsed.name).toBe('purple');
    expect(parsed.opacity).toBeUndefined();
  });

  it('reads a percentage alpha as itself', () => {
    expect(
      parseColor('color-mix(in oklab, var(--purple-color) 40%, transparent)')
        .opacity,
    ).toBe(40);
  });

  it('still reads a slash alpha off a static color function', () => {
    expect(parseColor('rgb(255 0 0 / .25)').opacity).toBe(25);
  });

  it('does not name a color after an operand of a color function', () => {
    const parsed = parseColor('color-mix(in oklab, #purple 50%, #red)');

    expect(parsed.name).toBeUndefined();
    expect(parsed.opacity).toBeUndefined();
  });
});

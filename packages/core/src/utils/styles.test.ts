import { renderStyles } from '../pipeline';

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

  it.each([
    ['rgb(255 0 0 / .25)', 25],
    ['rgb(0 0 0 / 50%)', 50],
    ['rgba(0, 0, 0, .5)', 50],
    ['hsla(0, 0%, 0%, 50%)', 50],
    ['oklab(50% 0 0 / 0)', 0],
    ['color(display-p3 1 0 0 / .5)', 50],
    ['rgb(255 0 0)', undefined],
    ['rgb(255, 0, 0)', undefined],
    ['rgb(255 0 0 / $alpha)', undefined],
    ['rgb(255 0 0 / calc(1 / 2))', undefined],
  ])('reads the alpha of a color function: %s', (value, opacity) => {
    expect(parseColor(value).opacity).toBe(opacity);
  });

  it('does not name a color after an operand of a color function', () => {
    const parsed = parseColor('color-mix(in oklab, #purple 50%, #red)');

    expect(parsed.name).toBeUndefined();
    expect(parsed.opacity).toBeUndefined();
  });
});

it.each(['#added', '#defaced'])('parseColor reads the token %s', (token) => {
  const name = token.slice(1);

  expect(parseColor(token)).toMatchObject({
    color: `var(--${name}-color)`,
    name,
  });
  expect(renderStyles({ '#line': token }, '.t')[0].declarations).toBe(
    `--line-color: var(--${name}-color);`,
  );
});

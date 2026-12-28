import { shadowStyle } from './shadow';

describe('shadowStyle', () => {
  it.each([
    ['0 1x 2x 3x $ring', '0 8px 16px 24px var(--ring)'],
    ['$ring 0 1x 2x 3x', 'var(--ring) 0 8px 16px 24px'],
    ['0 1x 2x 3x attr(data-c)', '0 8px 16px 24px attr(data-c)'],
    // Only one of the values is the color.
    ['0 1x 2x 3x $ring #a', '0 8px 16px 24px var(--a-color)'],
    ['0 1x 2x 3x 4x', '0 8px 16px 24px'],
    ['0 1x 2x 3x 4x $ring', '0 8px 16px 24px 32px'],
  ])('keeps a color that only the browser knows: %s', (shadow, expected) => {
    const css = String(shadowStyle({ shadow })?.['box-shadow']);
    expect(css.trim().replace(/\s+/g, ' ')).toBe(expected);
  });
});

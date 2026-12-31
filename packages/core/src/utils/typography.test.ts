import { presetStyle } from '../styles/preset';

import { generateTypographyTokens } from './typography';

describe('generateTypographyTokens', () => {
  it('should generate typography token entries', () => {
    expect(
      generateTypographyTokens({
        body: {
          fontSize: '16px',
          lineHeight: '24px',
          fontWeight: 400,
        },
      }),
    ).toEqual({
      '$body-font-size': '16px',
      '$body-line-height': '24px',
      '$body-letter-spacing': 'normal',
      '$body-font-weight': 400,
    });
  });

  it.each(['strong', 'bold', 'italic', 'icon', 'tight', 'normal', 'Bold'])(
    'throws for the preset name "%s", which `preset` reads as a modifier',
    (name) => {
      // No preset is read: the font stays as it is around the element.
      expect(presetStyle({ preset: name })).toMatchObject({
        'font-family': 'inherit',
      });
      expect(() =>
        generateTypographyTokens({
          [name]: { fontSize: '16px', lineHeight: '24px', fontWeight: 400 },
        }),
      ).toThrow(
        `Invalid typography preset name "${name}". This name is reserved as a preset modifier.`,
      );
    },
  );

  it('should support state maps for typography values', () => {
    expect(
      generateTypographyTokens({
        t2: {
          fontSize: '16px',
          lineHeight: '1.5',
          fontWeight: { _: '400', '@dark': '300' },
        },
      }),
    ).toEqual({
      '$t2-font-size': '16px',
      '$t2-line-height': '1.5',
      '$t2-letter-spacing': 'normal',
      '$t2-font-weight': { _: '400', '@dark': '300' },
    });
  });

  it('gives a number the unit that it has in a style, in a state map too', () => {
    expect(
      generateTypographyTokens({
        h1: {
          fontSize: { _: 32, '@mobile': 24 },
          lineHeight: 1.5,
          letterSpacing: -0.5,
          fontWeight: 400,
          boldFontWeight: 700,
          iconSize: 20,
        },
      }),
    ).toEqual({
      '$h1-font-size': { _: '32px', '@mobile': '24px' },
      '$h1-line-height': 1.5,
      '$h1-letter-spacing': '-0.5px',
      '$h1-font-weight': 400,
      '$h1-bold-font-weight': 700,
      '$h1-icon-size': '20px',
    });
  });

  it('should pass through state maps for all optional fields', () => {
    const result = generateTypographyTokens({
      h1: {
        fontSize: { _: '32px', '@mobile': '24px' },
        lineHeight: { _: '1.2', '@mobile': '1.3' },
        fontWeight: '700',
        boldFontWeight: { _: '800', '@dark': '900' },
        iconSize: { _: '24px', '@mobile': '20px' },
      },
    });
    expect(result['$h1-font-size']).toEqual({
      _: '32px',
      '@mobile': '24px',
    });
    expect(result['$h1-line-height']).toEqual({
      _: '1.2',
      '@mobile': '1.3',
    });
    expect(result['$h1-bold-font-weight']).toEqual({
      _: '800',
      '@dark': '900',
    });
    expect(result['$h1-icon-size']).toEqual({
      _: '24px',
      '@mobile': '20px',
    });
  });
});

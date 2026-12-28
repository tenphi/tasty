// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-nocheck
import { outlineStyle } from './outline';

describe('outlineStyle', () => {
  describe('basic outline', () => {
    it('returns null when outline is not defined', () => {
      expect(outlineStyle({})).toBeNull();
    });

    it('handles boolean true value as default (uses raw 1ow = 3px)', () => {
      // Note: The default CUSTOM_UNITS has ow: '3px', so 1ow resolves to 3px
      // In production, UI-kit reconfigures this to 'var(--outline-width)'
      const result = outlineStyle({ outline: true });
      expect(result).toEqual({
        outline: '3px solid var(--outline-color)',
      });
    });

    it('handles width value', () => {
      const result = outlineStyle({ outline: '2px' });
      expect(result).toEqual({
        outline: '2px solid var(--outline-color)',
      });
    });

    it('handles width and style', () => {
      const result = outlineStyle({ outline: '2px dashed' });
      expect(result).toEqual({
        outline: '2px dashed var(--outline-color)',
      });
    });

    it('keeps the first recognized line style', () => {
      expect(outlineStyle({ outline: '2px dashed solid' })).toEqual({
        outline: '2px dashed var(--outline-color)',
      });
    });

    it('handles width, style and color', () => {
      const result = outlineStyle({ outline: '2px dashed #red' });
      expect(result).toEqual({
        outline: '2px dashed var(--red-color)',
      });
    });

    it('handles numeric 0 to remove outline', () => {
      const result = outlineStyle({ outline: 0 });
      expect(result).toEqual({
        outline: '0 solid var(--outline-color)',
      });
    });

    it('handles string "0" to remove outline', () => {
      const result = outlineStyle({ outline: '0' });
      expect(result).toEqual({
        outline: '0 solid var(--outline-color)',
      });
    });

    it('handles outline: 0 with outlineOffset', () => {
      const result = outlineStyle({ outline: 0, outlineOffset: 1 });
      expect(result).toEqual({
        outline: '0 solid var(--outline-color)',
        'outline-offset': '1px',
      });
    });

    it('handles outline: "none" style', () => {
      const result = outlineStyle({ outline: 'none' });
      expect(result).toEqual({
        outline: '3px none var(--outline-color)',
      });
    });
  });

  describe("`auto`, the browser's own focus ring", () => {
    it.each([
      // The browser chooses what is left out.
      ['auto', 'auto'],
      ['2px auto', '2px auto'],
      ['auto thick', 'thick auto'],
      ['auto #a', 'auto var(--a-color)'],
      ['2px auto #a', '2px auto var(--a-color)'],
      ['auto $w', 'var(--w) auto'],
    ])('%s', (outline, css) => {
      expect(outlineStyle({ outline })).toEqual({ outline: css });
      expect(outlineStyle({ outline: `${outline} / 1x` })).toEqual({
        outline: css,
        'outline-offset': '8px',
      });
    });

    it('can have an offset of its own', () => {
      expect(outlineStyle({ outline: 'auto', outlineOffset: '2px' })).toEqual({
        outline: 'auto',
        'outline-offset': '2px',
      });
    });
  });

  describe('CSS-wide keywords', () => {
    it('passes through outline: inherit', () => {
      expect(outlineStyle({ outline: 'inherit' })).toEqual({
        outline: 'inherit',
      });
    });
  });

  describe('outline with offset (slash syntax)', () => {
    it('handles outline with offset', () => {
      const result = outlineStyle({ outline: '2px solid #red / 4px' });
      expect(result).toEqual({
        outline: '2px solid var(--red-color)',
        'outline-offset': '4px',
      });
    });

    it('handles width only with offset', () => {
      const result = outlineStyle({ outline: '2px / 4px' });
      expect(result).toEqual({
        outline: '2px solid var(--outline-color)',
        'outline-offset': '4px',
      });
    });

    it('handles custom unit offset', () => {
      const result = outlineStyle({ outline: '1px solid #blue / 2px' });
      expect(result).toEqual({
        outline: '1px solid var(--blue-color)',
        'outline-offset': '2px',
      });
    });

    it('handles default ow unit with offset (uses raw 1ow = 3px)', () => {
      // Note: The default CUSTOM_UNITS has ow: '3px', so 1ow resolves to 3px
      const result = outlineStyle({ outline: '1ow / 5px' });
      expect(result).toEqual({
        outline: '3px solid var(--outline-color)',
        'outline-offset': '5px',
      });
    });
  });

  describe('border styles', () => {
    it.each([
      'none',
      'hidden',
      'dotted',
      'dashed',
      'solid',
      'double',
      'groove',
      'ridge',
      'inset',
      'outset',
    ])('handles %s border style', (style) => {
      const result = outlineStyle({ outline: `2px ${style} #purple` });
      expect(result!.outline).toContain(style);
    });
  });

  describe('colors', () => {
    it('handles hash color token', () => {
      const result = outlineStyle({ outline: '2px solid #danger' });
      expect(result!.outline).toBe('2px solid var(--danger-color)');
    });

    it('uses default color when not specified', () => {
      const result = outlineStyle({ outline: '2px solid' });
      expect(result!.outline).toBe('2px solid var(--outline-color)');
    });

    it.each([
      ['2px Highlight', '2px solid highlight'],
      ['2px dotted ButtonText', '2px dotted buttontext'],
      ['2px red', '2px solid red'],
    ])('takes a color keyword as the color: %s', (outline, expected) => {
      expect(outlineStyle({ outline })!.outline).toBe(expected);
    });
  });

  describe('outlineOffset prop', () => {
    it('writes nothing for outlineOffset: false', () => {
      expect(outlineStyle({ outlineOffset: false })).toBeNull();
      expect(outlineStyle({ outline: '2px', outlineOffset: false })).toEqual({
        outline: '2px solid var(--outline-color)',
      });
    });

    it('handles outlineOffset as string', () => {
      const result = outlineStyle({ outlineOffset: '4px' });
      expect(result).toEqual({
        'outline-offset': '4px',
      });
    });

    it('is unset with an empty value', () => {
      expect(outlineStyle({ outlineOffset: '' })).toBeNull();
    });

    it('handles outlineOffset as number (converts to px)', () => {
      const result = outlineStyle({ outlineOffset: 8 });
      expect(result).toEqual({
        'outline-offset': '8px',
      });
    });

    it('combines outline with outlineOffset prop', () => {
      const result = outlineStyle({
        outline: '2px solid #red',
        outlineOffset: '4px',
      });
      expect(result).toEqual({
        outline: '2px solid var(--red-color)',
        'outline-offset': '4px',
      });
    });

    it('outlineOffset prop takes precedence over slash syntax', () => {
      // Issue #557: as `minWidth` wins over `width: 'min …'`, so a consumer
      // can change only the offset of a ring written as `outline: '… / …'`.
      const result = outlineStyle({
        outline: '2px solid #red / 6px',
        outlineOffset: '4px',
      });
      expect(result).toEqual({
        outline: '2px solid var(--red-color)',
        'outline-offset': '4px', // from the prop, not the slash syntax
      });
      expect(
        outlineStyle({ outline: '2px solid #red / 4px', outlineOffset: 0 }),
      ).toEqual({
        outline: '2px solid var(--red-color)',
        'outline-offset': '0px',
      });
    });

    it('keeps the slash offset where outlineOffset names none', () => {
      for (const outlineOffset of [null, undefined, false, true, '', ' ']) {
        expect(
          outlineStyle({
            outline: '2px solid #red / 6px',
            outlineOffset: outlineOffset as boolean | string | undefined,
          }),
        ).toEqual({
          outline: '2px solid var(--red-color)',
          'outline-offset': '6px',
        });
      }
    });

    it('handles outlineOffset with custom units', () => {
      // 1x = 8px in default CUSTOM_UNITS
      const result = outlineStyle({ outlineOffset: '1x' });
      expect(result).toEqual({
        'outline-offset': '8px',
      });
    });
  });

  describe('custom property references', () => {
    it('fills the style slot with a reference past the width', () => {
      // Colors are authored as `#name`, so a plain reference is a line style.
      expect(outlineStyle({ outline: '2px $my-style' })).toEqual({
        outline: '2px var(--my-style) var(--outline-color)',
      });
    });

    it('fills the style slot alongside a slash offset', () => {
      expect(outlineStyle({ outline: '2px $my-style / 4px' })).toEqual({
        outline: '2px var(--my-style) var(--outline-color)',
        'outline-offset': '4px',
      });
    });

    it('keeps a `-color` reference in the color slot', () => {
      expect(outlineStyle({ outline: '2px $my-outline-color' })).toEqual({
        outline: '2px solid var(--my-outline-color)',
      });
    });

    it('overflows into the color slot once width and style are taken', () => {
      expect(outlineStyle({ outline: '2px dashed $my-color' })).toEqual({
        outline: '2px dashed var(--my-color)',
      });
    });

    it('keeps the slot of a width word and a line style', () => {
      expect(outlineStyle({ outline: 'thin solid $c / 1x' })).toEqual({
        outline: 'thin solid var(--c)',
        'outline-offset': '8px',
      });
    });

    it('fills style then color from two references', () => {
      expect(
        outlineStyle({ outline: '2px $my-style $my-color / 4px' }),
      ).toEqual({
        outline: '2px var(--my-style) var(--my-color)',
        'outline-offset': '4px',
      });
    });
  });
});

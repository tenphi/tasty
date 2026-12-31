import { radiusStyle } from './radius';

describe('radiusStyle', () => {
  describe('basic functionality', () => {
    it('returns null when no radius provided', () => {
      expect(radiusStyle({})).toBeNull();
    });

    it('handles boolean true value', () => {
      expect(radiusStyle({ radius: true })).toEqual({
        'border-radius': '6px',
      });
    });

    it('handles number value', () => {
      expect(radiusStyle({ radius: 8 })).toEqual({
        'border-radius': '8px',
      });
    });

    it('handles single string value', () => {
      expect(radiusStyle({ radius: '1r' })).toEqual({
        'border-radius': '6px',
      });
    });
  });

  describe('CSS-wide keywords', () => {
    it('passes through radius: inherit', () => {
      expect(radiusStyle({ radius: 'inherit' })).toEqual({
        'border-radius': 'inherit',
      });
    });

    it('handles inherit with direction', () => {
      const result = radiusStyle({ radius: 'inherit left' });
      expect(result).toHaveProperty('border-top-left-radius', 'inherit');
      expect(result).toHaveProperty('border-bottom-left-radius', 'inherit');
    });

    it('writes equal keywords once', () => {
      for (const radius of ['inherit inherit', 'inherit inherit leaf']) {
        expect(radiusStyle({ radius })).toEqual({ 'border-radius': 'inherit' });
      }
    });

    it('writes longhands for a keyword next to another value', () => {
      expect(radiusStyle({ radius: 'inherit 1r' })).toEqual({
        'border-top-left-radius': 'inherit',
        'border-top-right-radius': '6px',
        'border-bottom-right-radius': 'inherit',
        'border-bottom-left-radius': '6px',
      });
      expect(radiusStyle({ radius: 'inherit 1r left' })).toEqual({
        'border-top-left-radius': 'inherit',
        'border-top-right-radius': '0',
        'border-bottom-right-radius': '0',
        'border-bottom-left-radius': 'inherit',
      });
    });
  });

  describe('elliptical corners, with a slash', () => {
    it.each([
      ['1r / 2r', '6px / 12px'],
      ['50% / 10%', '50% / 10%'],
      ['1r 2r / 3r', '6px 12px / 18px'],
      ['1r 2r 3r 4r / 4r 3r 2r 1r', '6px 12px 18px 24px / 24px 18px 12px 6px'],
      ['$a / ($b, 1r)', 'var(--a) / var(--b, 6px)'],
      ['2r / 0', '12px / 0'],
    ])('%s', (radius, css) => {
      expect(radiusStyle({ radius })).toEqual({ 'border-radius': css });
    });
  });

  describe('single-corner modifiers', () => {
    it('rounds only the named corner, defaulting to 1r', () => {
      expect(radiusStyle({ radius: 'top-right' })).toEqual({
        'border-radius': '0 6px 0 0',
      });
      expect(radiusStyle({ radius: 'bottom-left' })).toEqual({
        'border-radius': '0 0 0 6px',
      });
    });

    it('rounds only the named corner with an explicit value', () => {
      expect(radiusStyle({ radius: '1r top-right' })).toEqual({
        'border-radius': '0 6px 0 0',
      });
      expect(radiusStyle({ radius: '4px top-left' })).toEqual({
        'border-radius': '4px 0 0 0',
      });
    });

    it('keeps edge modifiers addressing the corner pair', () => {
      expect(radiusStyle({ radius: 'top' })).toEqual({
        'border-radius': '6px 6px 0 0',
      });
    });

    it('combines an edge modifier with a single corner', () => {
      expect(radiusStyle({ radius: 'top bottom-right' })).toEqual({
        'border-radius': '6px 6px 6px 0',
      });
    });

    it('applies a CSS-wide keyword to a single corner', () => {
      expect(radiusStyle({ radius: 'inherit top-right' })).toEqual({
        'border-top-right-radius': 'inherit',
      });
    });
  });
});

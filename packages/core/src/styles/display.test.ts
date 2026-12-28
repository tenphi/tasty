// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-nocheck
import { displayStyle } from './display';

describe('displayStyle', () => {
  describe('basic display and hide', () => {
    it('returns null when no props provided', () => {
      expect(displayStyle({})).toBeNull();
    });

    it('returns display value when provided', () => {
      expect(displayStyle({ display: 'flex' })).toEqual({ display: 'flex' });
    });

    it('returns display: none when hide is true', () => {
      expect(displayStyle({ hide: true })).toEqual({ display: 'none' });
    });

    it('hide takes precedence over display', () => {
      expect(displayStyle({ display: 'flex', hide: true })).toEqual({
        display: 'none',
      });
    });
  });

  describe('whiteSpace pass-through', () => {
    it('passes through whiteSpace when provided', () => {
      expect(displayStyle({ whiteSpace: 'pre-wrap' })).toEqual({
        'white-space': 'pre-wrap',
      });
    });

    it('combines display and whiteSpace', () => {
      expect(
        displayStyle({
          display: 'block',
          whiteSpace: 'nowrap',
        }),
      ).toEqual({
        display: 'block',
        'white-space': 'nowrap',
      });
    });

    it('leaves overflow to the overflow handler', () => {
      expect(displayStyle({ overflow: 'auto' })).toBeNull();
      expect(displayStyle({ textOverflow: 'ellipsis' })).not.toHaveProperty(
        'overflow',
      );
    });
  });

  describe('textOverflow - single line ellipsis', () => {
    it('handles ellipsis modifier', () => {
      const result = displayStyle({ textOverflow: 'ellipsis' });
      expect(result).toEqual({
        'text-overflow': 'ellipsis',
        'white-space': 'nowrap',
      });
    });

    it('handles clip modifier', () => {
      const result = displayStyle({ textOverflow: 'clip' });
      expect(result).toEqual({
        'text-overflow': 'clip',
        'white-space': 'nowrap',
      });
    });
  });

  describe('textOverflow - multi-line clamping', () => {
    it('handles ellipsis with line count (ellipsis / 2)', () => {
      const result = displayStyle({ textOverflow: 'ellipsis / 2' });
      expect(result).toEqual({
        'text-overflow': 'ellipsis',
        'white-space': 'initial',
        display: '-webkit-box',
        '-webkit-box-orient': 'vertical',
        '-webkit-line-clamp': 2,
        'line-clamp': 2,
      });
    });

    it('handles ellipsis with 3 lines', () => {
      const result = displayStyle({ textOverflow: 'ellipsis / 3' });
      expect(result).toEqual({
        'text-overflow': 'ellipsis',
        'white-space': 'initial',
        display: '-webkit-box',
        '-webkit-box-orient': 'vertical',
        '-webkit-line-clamp': 3,
        'line-clamp': 3,
      });
    });

    it('handles clip with line count', () => {
      const result = displayStyle({ textOverflow: 'clip / 2' });
      expect(result).toEqual({
        'text-overflow': 'clip',
        'white-space': 'initial',
        display: '-webkit-box',
        '-webkit-box-orient': 'vertical',
        '-webkit-line-clamp': 2,
        'line-clamp': 2,
      });
    });

    it.each([
      ['ellipsis / $lines', 'var(--lines)'],
      ['ellipsis / ($n + 1)', 'calc(var(--n) + 1)'],
    ])('leaves a count to the browser: %s', (textOverflow, lines) => {
      expect(displayStyle({ textOverflow })).toMatchObject({
        display: '-webkit-box',
        '-webkit-line-clamp': lines,
        'line-clamp': lines,
      });
    });

    it('prefers the ellipsis', () => {
      expect(displayStyle({ textOverflow: 'clip ellipsis' })).toEqual({
        'text-overflow': 'ellipsis',
        'white-space': 'nowrap',
      });
    });

    it('preserves declaration insertion order', () => {
      const result = displayStyle({ textOverflow: 'ellipsis / 3' });

      expect(Object.keys(result!)).toEqual([
        'text-overflow',
        'display',
        '-webkit-box-orient',
        '-webkit-line-clamp',
        'line-clamp',
        'white-space',
      ]);
    });

    it.each([['unsupported'], ['"…"']])(
      'writes %s as it is',
      (textOverflow) => {
        expect(displayStyle({ textOverflow })).toEqual({
          'text-overflow': textOverflow,
        });
      },
    );
  });

  describe('textOverflow - reset', () => {
    it('handles boolean true as an ellipsis', () => {
      expect(displayStyle({ textOverflow: true })).toEqual({
        'text-overflow': 'ellipsis',
        'white-space': 'nowrap',
      });
    });

    it('handles "initial" string as reset', () => {
      const result = displayStyle({ textOverflow: 'initial' });
      expect(result).toEqual({ 'text-overflow': 'initial' });
    });

    it('handles false as no-op', () => {
      const result = displayStyle({ textOverflow: false });
      expect(result).toBeNull();
    });
  });

  describe('textOverflow - priority over user values', () => {
    it('user whiteSpace overrides textOverflow default white-space', () => {
      const result = displayStyle({
        textOverflow: 'ellipsis',
        whiteSpace: 'pre-wrap',
      });
      expect(result!['white-space']).toBe('pre-wrap');
    });

    it('multi-line textOverflow display takes precedence over user display', () => {
      const result = displayStyle({
        textOverflow: 'ellipsis / 2',
        display: 'flex',
      });
      expect(result!['display']).toBe('-webkit-box');
    });

    it('hide still takes precedence over textOverflow display', () => {
      const result = displayStyle({
        textOverflow: 'ellipsis / 2',
        hide: true,
      });
      expect(result!['display']).toBe('none');
    });
  });

  describe('textOverflow - user values preserved when not overridden', () => {
    it('preserves user display with single-line textOverflow', () => {
      const result = displayStyle({
        textOverflow: 'ellipsis',
        display: 'flex',
      });
      expect(result!['display']).toBe('flex');
    });

    it('user whiteSpace overrides multi-line textOverflow default white-space', () => {
      const result = displayStyle({
        textOverflow: 'ellipsis / 2',
        whiteSpace: 'pre-wrap',
      });
      expect(result!['white-space']).toBe('pre-wrap');
    });
  });
});

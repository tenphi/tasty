// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-nocheck
import { renderStyles } from '../pipeline';

import { borderStyle } from './border';

describe('borderStyle', () => {
  it('returns null when border is not defined', () => {
    expect(borderStyle({})).toBeNull();
  });

  it('handles boolean true value', () => {
    const result = borderStyle({ border: true });
    // 1bw is converted to 1px by tasty parser
    expect(result.border).toContain('1px');
    expect(result.border).toContain('solid');
    expect(result.border).toContain('var(--border-color)');
  });

  it('handles simple border value', () => {
    const result = borderStyle({ border: '1bw' });
    // 1bw is converted to 1px by tasty parser
    expect(result.border).toContain('1px');
    expect(result.border).toContain('solid');
  });

  it('handles border with style', () => {
    const result = borderStyle({ border: '2bw dashed' });
    expect(result.border).toContain('2px');
    expect(result.border).toContain('dashed');
  });

  it('handles border with color', () => {
    const result = borderStyle({ border: '1bw #red' });
    expect(result.border).toContain('var(--red-color)');
  });

  it.each([
    ['1bw Highlight', '1px solid highlight'],
    ['1bw dashed CanvasText', '1px dashed canvastext'],
    ['1bw rebeccapurple', '1px solid rebeccapurple'],
    ['1bw var(--accent, Highlight)', '1px solid var(--accent, Highlight)'],
    ['1bw ($accent, Highlight)', '1px solid var(--accent, Highlight)'],
  ])('takes a color keyword as the color: %s', (border, expected) => {
    expect(borderStyle({ border })).toEqual({ border: expected });
  });

  it('handles border with direction', () => {
    const result = borderStyle({ border: '1bw top' });
    expect(result['border-top']).toContain('1px');
    expect(result['border-right']).toContain('0');
    expect(result['border-bottom']).toContain('0');
    expect(result['border-left']).toContain('0');
  });

  it('handles border with multiple directions', () => {
    const result = borderStyle({ border: '1bw top bottom' });
    expect(result['border-top']).toContain('1px');
    expect(result['border-bottom']).toContain('1px');
    expect(result['border-right']).toContain('0');
    expect(result['border-left']).toContain('0');
  });

  it.each(['top', 'right', 'bottom', 'left'])(
    'maps the %s modifier to its physical side',
    (direction) => {
      const result = borderStyle({ border: `2bw ${direction}` });

      for (const side of ['top', 'right', 'bottom', 'left']) {
        expect(result[`border-${side}`]).toContain(
          side === direction ? '2px' : '0',
        );
      }
    },
  );

  it('handles complete border definition', () => {
    const result = borderStyle({ border: '2bw dashed #purple' });
    expect(result.border).toContain('2px');
    expect(result.border).toContain('dashed');
    expect(result.border).toContain('var(--purple-color)');
  });

  it('keeps the first recognized line-style modifier', () => {
    expect(borderStyle({ border: '1bw dashed solid' }).border).toContain(
      'dashed',
    );
  });

  describe('CSS-wide keywords', () => {
    it('passes through border: inherit', () => {
      expect(borderStyle({ border: 'inherit' })).toEqual({
        border: 'inherit',
      });
    });

    it('passes through border: revert', () => {
      expect(borderStyle({ border: 'revert' })).toEqual({
        border: 'revert',
      });
    });
  });

  describe('custom property references', () => {
    it('fills the style slot with a reference past the width', () => {
      // Colors are authored as `#name`, so a plain reference is a line style.
      expect(borderStyle({ border: '1bw $my-style' })).toEqual({
        border: '1px var(--my-style) var(--border-color)',
      });
    });

    it('fills width and style from two references', () => {
      expect(borderStyle({ border: '$my-width $my-style' })).toEqual({
        border: 'var(--my-width) var(--my-style) var(--border-color)',
      });
    });

    it('takes a lone reference as the width', () => {
      expect(borderStyle({ border: '$my-width' })).toEqual({
        border: 'var(--my-width) solid var(--border-color)',
      });
    });

    it('overflows into the color slot once width and style are taken', () => {
      // Nothing else is free, so the reference is the color rather than dropped.
      expect(borderStyle({ border: '1bw dashed $my-color' })).toEqual({
        border: '1px dashed var(--my-color)',
      });
    });

    it('fills style then color from two references', () => {
      expect(borderStyle({ border: '1bw $my-style $my-color' })).toEqual({
        border: '1px var(--my-style) var(--my-color)',
      });
    });

    it('keeps a color token ahead of a reference', () => {
      expect(borderStyle({ border: '1bw $my-style #purple' })).toEqual({
        border: '1px var(--my-style) var(--purple-color)',
      });
    });

    it('keeps a `-color` reference in the color slot', () => {
      expect(borderStyle({ border: '1bw $my-border-color' })).toEqual({
        border: '1px solid var(--my-border-color)',
      });
    });

    it('ignores a second length rather than emitting it as the style', () => {
      // Two lengths are not valid in the shorthand; promoting one would emit an
      // invalid declaration instead of dropping the extra value.
      expect(borderStyle({ border: '1bw 2px' })).toEqual({
        border: '1px solid var(--border-color)',
      });
    });

    it.each([
      // Each word and each length keeps its slot, in any order.
      ['thin solid $c', 'thin solid var(--c)'],
      ['thin $s', 'thin var(--s) var(--border-color)'],
      ['$s $c 1bw', '1px var(--s) var(--c)'],
      ['solid $c 1bw', '1px solid var(--c)'],
      ['solid $c', 'var(--c) solid var(--border-color)'],
      ['1bw solid attr(data-c)', '1px solid attr(data-c)'],
      [
        '1bw solid if(style(--a: b): red; else: blue)',
        '1px solid if(style(--a: b): red; else: blue)',
      ],
      // A function is no line style, and one of math is no color.
      ['1bw attr(data-c)', '1px solid attr(data-c)'],
      ['1bw solid (1x + 2px)', '1px solid var(--border-color)'],
      ['$s (1bw + 1px)', 'calc(1px + 1px) var(--s) var(--border-color)'],
    ])('fills the slots that are free: %s', (border, expected) => {
      expect(borderStyle({ border })).toEqual({ border: expected });
      expect(borderStyle({ borderTop: border })).toEqual({
        'border-top': expected,
      });
    });

    it('applies per group in multi-group syntax', () => {
      const result = borderStyle({ border: '1bw $a, 2bw $b top' });
      expect(result['border-top']).toBe('2px var(--b) var(--border-color)');
      expect(result['border-left']).toBe('1px var(--a) var(--border-color)');
    });
  });

  // Multi-group support tests
  describe('multi-group support', () => {
    it('handles multiple groups with base and direction override', () => {
      // All sides 1bw, then top overridden to 2bw
      const result = borderStyle({ border: '1bw, 2bw top' });
      expect(result['border-top']).toContain('2px');
      expect(result['border-right']).toContain('1px');
      expect(result['border-bottom']).toContain('1px');
      expect(result['border-left']).toContain('1px');
    });

    it('handles multiple groups with different colors', () => {
      const result = borderStyle({ border: '1bw #red, 1bw #blue top' });
      expect(result['border-top']).toContain('var(--blue-color)');
      expect(result['border-right']).toContain('var(--red-color)');
      expect(result['border-bottom']).toContain('var(--red-color)');
      expect(result['border-left']).toContain('var(--red-color)');
    });

    it('handles multiple groups with different styles', () => {
      const result = borderStyle({ border: '1bw solid, dashed top bottom' });
      expect(result['border-top']).toContain('dashed');
      expect(result['border-bottom']).toContain('dashed');
      expect(result['border-right']).toContain('solid');
      expect(result['border-left']).toContain('solid');
    });

    it('handles three groups with cascading overrides', () => {
      // Base: 1bw, top/bottom: 2bw, left: 3bw
      const result = borderStyle({ border: '1bw, 2bw top bottom, 3bw left' });
      expect(result['border-top']).toContain('2px');
      expect(result['border-bottom']).toContain('2px');
      expect(result['border-right']).toContain('1px');
      expect(result['border-left']).toContain('3px');
    });

    it('later group fully overrides earlier group for same direction', () => {
      const result = borderStyle({
        border: '1bw solid #red top, 2bw dashed #blue top',
      });
      // Only top defined, should be from second group
      expect(result['border-top']).toContain('2px');
      expect(result['border-top']).toContain('dashed');
      expect(result['border-top']).toContain('var(--blue-color)');
    });

    it('maintains backward compatibility with single group all-directions', () => {
      const result = borderStyle({ border: '1bw solid #purple' });
      // Should use shorthand `border` property
      expect(result.border).toBeDefined();
      expect(result['border-top']).toBeUndefined();
    });

    it('maintains backward compatibility with single group with directions', () => {
      const result = borderStyle({ border: '1bw top left' });
      expect(result['border-top']).toContain('1px');
      expect(result['border-left']).toContain('1px');
      expect(result['border-right']).toContain('0');
      expect(result['border-bottom']).toContain('0');
    });

    it('handles all-directions override in multi-group', () => {
      // First group sets all, second group overrides all
      const result = borderStyle({ border: '1bw #red, 2bw #blue' });
      // Should use shorthand since no specific directions
      expect(result.border).toContain('2px');
      expect(result.border).toContain('var(--blue-color)');
    });
  });
  describe('what a group with a direction leaves out', () => {
    /** The four lines, from the top clockwise. */
    const linesOf = (border: string) => {
      const css = borderStyle({ border })!;
      return ['top', 'right', 'bottom', 'left'].map(
        (side) => css[`border-${side}`] ?? css.border,
      );
    };
    const base = '2px dashed var(--a-color)';

    it.each([
      ['3bw top', '3px dashed var(--a-color)'],
      ['#b top', '2px dashed var(--b-color)'],
      ['dotted top', '2px dotted var(--a-color)'],
      ['thick top', 'thick dashed var(--a-color)'],
      ['0 top', '0 dashed var(--a-color)'],
      ['3bw solid #b top', '3px solid var(--b-color)'],
      ['3bw $style top', '3px var(--style) var(--a-color)'],
      ['inherit top', 'inherit'],
    ])('comes from the group for all sides: %s', (group, top) => {
      expect(linesOf(`2bw dashed #a, ${group}`)).toEqual([
        top,
        base,
        base,
        base,
      ]);
    });

    it('is the whole line for a group with only a direction', () => {
      expect(borderStyle({ border: '2bw dashed #a, top' })).toEqual({
        border: base,
      });
    });

    it.each([
      ['none', '1px solid var(--border-color)'],
      ['0', '1px solid var(--border-color)'],
      ['0px dashed #a', '1px dashed var(--a-color)'],
      ['2bw hidden #a', '2px solid var(--a-color)'],
    ])('is no width or style that hides the line: %s', (hidden, top) => {
      expect(linesOf(`${hidden}, top`)[0]).toBe(top);
    });

    it.each(['$w', '(1bw + 1px)', 'medium'])(
      'can be a width of %s',
      (width) => {
        const [top, right] = linesOf(`${width} #a, #b top`);

        expect(top).toBe(right.replace('--a-', '--b-'));
        expect(top).not.toMatch(/^1px/);
      },
    );

    it('comes from no other group with a direction', () => {
      expect(linesOf('2bw dashed #a, 3bw #b top, dotted bottom')).toEqual([
        '3px dashed var(--b-color)',
        base,
        '2px dotted var(--a-color)',
        base,
      ]);
      expect(linesOf('2bw dashed #a top, bottom #b')).toEqual([
        base,
        '0 solid var(--border-color)',
        '1px solid var(--b-color)',
        '0 solid var(--border-color)',
      ]);
    });

    it('is the default where the group for all sides has it, or a keyword', () => {
      expect(linesOf('2bw, #a top')[0]).toBe('2px solid var(--a-color)');
      expect(linesOf('#a, 2bw top')[0]).toBe('2px solid var(--a-color)');
      expect(linesOf('inherit, #a top')).toEqual([
        '1px solid var(--a-color)',
        'inherit',
        'inherit',
        'inherit',
      ]);
    });
  });

  describe('side longhands', () => {
    it('has the defaults of `border`', () => {
      expect(borderStyle({ borderTop: '2px solid #red' })).toEqual({
        'border-top': '2px solid var(--red-color)',
      });
      expect(borderStyle({ borderLeft: 2 })).toEqual({
        'border-left': '2px solid var(--border-color)',
      });
      expect(borderStyle({ borderTop: '#red' })).toEqual({
        'border-top': '1px solid var(--red-color)',
      });
      expect(borderStyle({ borderRight: 'dashed' })).toEqual({
        'border-right': '1px dashed var(--border-color)',
      });
      expect(borderStyle({ borderBottom: 'inherit' })).toEqual({
        'border-bottom': 'inherit',
      });
      expect(borderStyle({ borderTop: 0 })).toEqual({
        'border-top': '0 solid var(--border-color)',
      });
      expect(borderStyle({ borderTop: false })).toBeNull();

      const all = { borderTop: true, borderRight: true };
      expect(
        borderStyle({ ...all, borderBottom: true, borderLeft: true }),
      ).toEqual({
        'border-top': '1px solid var(--border-color)',
        'border-right': '1px solid var(--border-color)',
        'border-bottom': '1px solid var(--border-color)',
        'border-left': '1px solid var(--border-color)',
      });
    });

    it('comes after the border shorthand', () => {
      const result = borderStyle({
        border: '1px solid #333',
        borderTop: '2px solid red',
      });

      expect(Object.entries(result)).toEqual([
        ['border', '1px solid var(--333-color, #333)'],
        ['border-top', '2px solid red'],
      ]);
    });

    it('replaces the side a directional border sets', () => {
      expect(
        borderStyle({ border: '1bw top', borderLeft: '2px dashed' }),
      ).toEqual({
        'border-top': '1px solid var(--border-color)',
        'border-right': '0 solid var(--border-color)',
        'border-bottom': '0 solid var(--border-color)',
        'border-left': '2px dashed var(--border-color)',
      });
    });

    it('applies over a border state map in every state', () => {
      const rules = renderStyles(
        {
          border: { _: '1px solid #333', light: '1px solid #eee' },
          borderTop: '2px solid red',
        },
        '.t',
      );

      expect(rules.map((rule) => [rule.selector, rule.declarations])).toEqual([
        [
          '.t:where(:not([data-light]))',
          'border: 1px solid var(--333-color, #333); border-top: 2px solid red;',
        ],
        [
          '.t:where([data-light])',
          'border: 1px solid var(--eee-color, #eee); border-top: 2px solid red;',
        ],
      ]);
    });

    it('follows its own state map over a plain border', () => {
      const rules = renderStyles(
        { border: '1px solid #333', borderTop: { _: false, open: '0' } },
        '.t',
      );

      expect(rules.map((rule) => [rule.selector, rule.declarations])).toEqual([
        [
          '.t:where(:not([data-open]))',
          'border: 1px solid var(--333-color, #333);',
        ],
        [
          '.t:where([data-open])',
          'border: 1px solid var(--333-color, #333); border-top: 0 solid var(--border-color);',
        ],
      ]);
    });
  });
});

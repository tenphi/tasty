import type { MockInstance } from 'vitest';

import { renderStyles } from '../pipeline/index';
import { resetStyleWarnings } from '../utils/warnings';

import { overflowStyle } from './overflow';
import { scrollbarStyle } from './scrollbar';

/**
 * What the scrollbar and overflow handlers write together: `always` needs a
 * scrolling `overflow`, which the overflow handler writes.
 */
function css(
  props: Parameters<typeof scrollbarStyle>[0],
): Record<string, string> {
  const result = scrollbarStyle(props);

  if (!result) throw new Error('scrollbarStyle returned null');

  return { ...result, ...overflowStyle(props) };
}

describe('scrollbarStyle', () => {
  it('returns null when scrollbar is not defined', () => {
    expect(scrollbarStyle({})).toBeNull();
  });

  it('handles boolean true as thin', () => {
    const result = css({ scrollbar: true });

    expect(result['scrollbar-width']).toBe('thin');
    expect(result['scrollbar-color']).toBeDefined();
  });

  it('handles "none" modifier', () => {
    const result = css({ scrollbar: 'none' });

    expect(result['scrollbar-width']).toBe('none');
    expect(result['scrollbar-color']).toBeUndefined();
  });

  it('handles "thin" width value', () => {
    const result = css({ scrollbar: 'thin' });

    expect(result['scrollbar-width']).toBe('thin');
    expect(result['scrollbar-color']).toBeDefined();
  });

  it('handles "auto" width value', () => {
    const result = css({ scrollbar: 'auto' });

    expect(result['scrollbar-width']).toBe('auto');
    expect(result['scrollbar-color']).toBeDefined();
  });

  it('handles "auto" with custom colors', () => {
    const result = css({ scrollbar: 'auto #red #blue' });

    expect(result['scrollbar-width']).toBe('auto');
    expect(result['scrollbar-color']).toBe(
      'var(--red-color) var(--blue-color)',
    );
  });

  it('returns null for empty string', () => {
    const result = scrollbarStyle({ scrollbar: '' });

    expect(result).toBeNull();
  });

  it('handles custom thumb and track colors', () => {
    const result = css({ scrollbar: '#red #blue' });

    expect(result['scrollbar-width']).toBe('thin');
    expect(result['scrollbar-color']).toBe(
      'var(--red-color) var(--blue-color)',
    );
  });

  it('handles thin with custom colors', () => {
    const result = css({ scrollbar: 'thin #purple #dark' });

    expect(result['scrollbar-width']).toBe('thin');
    expect(result['scrollbar-color']).toBe(
      'var(--purple-color) var(--dark-color)',
    );
  });

  it('uses default colors when none specified', () => {
    const result = css({ scrollbar: 'thin' });

    expect(result['scrollbar-color']).toBe(
      'var(--scrollbar-thumb-color) var(--scrollbar-track-color, transparent)',
    );
  });

  it('uses default track color when only thumb is specified', () => {
    const result = css({ scrollbar: '#danger' });

    expect(result['scrollbar-width']).toBe('thin');
    expect(result['scrollbar-color']).toBe(
      'var(--danger-color) var(--scrollbar-track-color, transparent)',
    );
  });

  it('handles "stable" modifier', () => {
    const result = css({ scrollbar: 'thin stable' });

    expect(result['scrollbar-width']).toBe('thin');
    expect(result['scrollbar-gutter']).toBe('stable');
  });

  it('handles "both-edges" modifier', () => {
    const result = css({ scrollbar: 'thin both-edges' });

    expect(result['scrollbar-width']).toBe('thin');
    expect(result['scrollbar-gutter']).toBe('stable both-edges');
  });

  it('handles "always" modifier', () => {
    const result = css({ scrollbar: 'always' });

    expect(result['scrollbar-width']).toBe('thin');
    expect(result['overflow']).toBe('scroll');
    expect(result['scrollbar-gutter']).toBe('stable');
  });

  it('handles "always" with overflow="auto"', () => {
    const result = css({
      scrollbar: 'always',
      overflow: 'auto',
    });

    expect(result['scrollbar-width']).toBe('thin');
    expect(result['overflow']).toBe('auto');
    expect(result['scrollbar-gutter']).toBe('stable');
  });

  it.each(['hidden auto', 'scroll hidden', 'auto scroll'])(
    'reserves the gutter for "always" with overflow="%s"',
    (overflow) => {
      const result = css({ scrollbar: 'always', overflow });

      expect(result['overflow']).toBe(overflow);
      expect(result['scrollbar-gutter']).toBe('stable');
    },
  );

  it('skips scrollbar-gutter when "always" is used with non-scrollable overflow', () => {
    const result = css({
      scrollbar: 'always',
      overflow: 'hidden',
    });

    expect(result['scrollbar-width']).toBe('thin');
    expect(result['overflow']).toBe('hidden');
    expect(result['scrollbar-gutter']).toBeUndefined();
  });

  it('handles "always" with colors', () => {
    const result = css({
      scrollbar: 'always #primary #white',
    });

    expect(result['scrollbar-width']).toBe('thin');
    expect(result['overflow']).toBe('scroll');
    expect(result['scrollbar-gutter']).toBe('stable');
    expect(result['scrollbar-color']).toBe(
      'var(--primary-color) var(--white-color)',
    );
  });

  it('combines thin + stable + colors', () => {
    const result = css({
      scrollbar: 'thin stable #red #blue',
    });

    expect(result['scrollbar-width']).toBe('thin');
    expect(result['scrollbar-gutter']).toBe('stable');
    expect(result['scrollbar-color']).toBe(
      'var(--red-color) var(--blue-color)',
    );
  });

  it('combines always + both-edges', () => {
    const result = css({
      scrollbar: 'always both-edges',
    });

    expect(result['scrollbar-width']).toBe('thin');
    expect(result['overflow']).toBe('scroll');
    expect(result['scrollbar-gutter']).toBe('stable both-edges');
  });

  it('ignores extra colors beyond thumb and track', () => {
    const result = css({
      scrollbar: '#red #blue #green',
    });

    expect(result['scrollbar-width']).toBe('thin');
    expect(result['scrollbar-color']).toBe(
      'var(--red-color) var(--blue-color)',
    );
  });

  it('skips scrollbar-gutter when "always" is used with overflow="visible"', () => {
    const result = css({
      scrollbar: 'always',
      overflow: 'visible',
    });

    expect(result['scrollbar-width']).toBe('thin');
    expect(result['overflow']).toBe('visible');
    expect(result['scrollbar-gutter']).toBeUndefined();
  });

  it('skips scrollbar-gutter when "always" is used with overflow="clip"', () => {
    const result = css({
      scrollbar: 'always',
      overflow: 'clip',
    });

    expect(result['scrollbar-width']).toBe('thin');
    expect(result['overflow']).toBe('clip');
    expect(result['scrollbar-gutter']).toBeUndefined();
  });

  it('never writes overflow, which belongs to the overflow handler', () => {
    expect(scrollbarStyle({ scrollbar: 'always' })).not.toHaveProperty(
      'overflow',
    );
    expect(
      scrollbarStyle({ scrollbar: 'always', overflow: 'auto' }),
    ).not.toHaveProperty('overflow');
  });

  it('"always" with truncating text overflow reserves no gutter', () => {
    const result = css({ scrollbar: 'always', textOverflow: 'ellipsis' });

    expect(result['overflow']).toBe('hidden');
    expect(result['scrollbar-width']).toBe('thin');
    expect(result['scrollbar-gutter']).toBeUndefined();
  });

  describe('conflicting modifiers', () => {
    let warnSpy: MockInstance<typeof console.warn>;

    beforeEach(() => {
      resetStyleWarnings();
      vi.stubEnv('NODE_ENV', 'development');
      warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    });

    afterEach(() => {
      warnSpy.mockRestore();
      vi.unstubAllEnvs();
    });

    it('"none" wins over other modifiers and warns', () => {
      const result = css({ scrollbar: 'none always' });

      expect(result['scrollbar-width']).toBe('none');
      expect(result['overflow']).toBeUndefined();
      expect(result['scrollbar-gutter']).toBeUndefined();
      expect(result['scrollbar-color']).toBeUndefined();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('"none" hides the scrollbar.'),
      );
    });

    it('"none" with colors warns about ignored tokens', () => {
      const result = css({ scrollbar: 'none #red #blue' });

      expect(result['scrollbar-width']).toBe('none');
      expect(result['scrollbar-color']).toBeUndefined();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('"none" hides the scrollbar.'),
      );
    });

    it('"none stable" warns and ignores stable', () => {
      const result = css({ scrollbar: 'none stable' });

      expect(result['scrollbar-width']).toBe('none');
      expect(result['scrollbar-gutter']).toBeUndefined();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('"none" hides the scrollbar.'),
      );
    });

    it('"none" alone does not warn', () => {
      scrollbarStyle({ scrollbar: 'none' });

      expect(warnSpy).not.toHaveBeenCalled();
    });
  });
});

describe('scrollbar pipeline integration', () => {
  it('should produce valid CSS without [object Object]', () => {
    const result = renderStyles({ scrollbar: 'thin #purple #dark' }, '.demo');

    expect(result.length).toBeGreaterThan(0);

    for (const rule of result) {
      expect(rule.declarations).not.toContain('[object Object]');
    }

    const rootRule = result.find((r) => r.selector === '.demo');
    expect(rootRule).toBeDefined();
    expect(rootRule!.declarations).toContain('scrollbar-width');
    expect(rootRule!.declarations).toContain('scrollbar-color');
  });

  it('should handle scrollbar with state conditions', () => {
    const styles = {
      scrollbar: {
        _: 'thin',
        hovered: 'thin #red',
      },
    };

    const result = renderStyles(styles, '.test');

    expect(result.length).toBeGreaterThan(0);

    for (const rule of result) {
      expect(rule.declarations).not.toContain('[object Object]');
    }
  });

  it('should produce correct declarations for "none"', () => {
    const result = renderStyles({ scrollbar: 'none' }, '.hidden');

    const rootRule = result.find((r) => r.selector === '.hidden');
    expect(rootRule).toBeDefined();
    expect(rootRule!.declarations).toContain('scrollbar-width');
    expect(rootRule!.declarations).not.toContain('scrollbar-color');
  });

  it('writes overflow once per value, next to a plain scrollbar', () => {
    const result = renderStyles(
      { overflow: { _: 'auto', hovered: 'hidden' }, scrollbar: 'none' },
      '.box',
    );
    const css = result.map((r) => `${r.selector}{${r.declarations}}`).join('');

    expect(css.match(/scrollbar-width/g)).toHaveLength(1);
    expect(css).toContain('overflow: auto');
    expect(css).toContain('overflow: hidden');
  });

  it('writes overflow once when text overflow truncates and scrollbar is "always"', () => {
    const result = renderStyles(
      { textOverflow: 'ellipsis', scrollbar: 'always' },
      '.box',
    );
    const css = result.map((r) => r.declarations).join('');

    expect(css.match(/(?<![\w-])overflow:/g)).toHaveLength(1);
    expect(css).toContain('overflow: hidden');
    expect(css).not.toContain('scrollbar-gutter');
  });
});

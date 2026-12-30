import { resetStyleWarnings } from '../utils/warnings';

import { transitionStyle } from './transition';

describe('transitionStyle', () => {
  describe('basic functionality', () => {
    it('returns null when no transition is provided', () => {
      expect(transitionStyle({ transition: undefined })).toBeNull();
      expect(transitionStyle({ transition: '' })).toBeNull();
      expect(transitionStyle({ transition: false })).toBeNull();
    });

    it('handles semantic name with duration', () => {
      const result = transitionStyle({ transition: 'fill 0.2s' });
      expect(result).toEqual({
        transition: 'background-color 0.2s',
      });
    });

    it('handles semantic name with duration and easing', () => {
      const result = transitionStyle({ transition: 'fade 0.15s ease-in' });
      expect(result).toEqual({
        transition: ['mask 0.15s ease-in', 'mask-composite 0.15s ease-in'].join(
          ', ',
        ),
      });
    });

    it('handles semantic name with duration, easing and delay', () => {
      const result = transitionStyle({
        transition: 'fill 0.2s ease-out 0.1s',
      });
      expect(result).toEqual({
        transition: 'background-color 0.2s ease-out 0.1s',
      });
    });
  });

  describe('CSS-wide keywords', () => {
    it('passes through transition: inherit', () => {
      expect(transitionStyle({ transition: 'inherit' })).toEqual({
        transition: 'inherit',
      });
    });

    it.each(['none', 'None', ' none ', 'none /* off */'])(
      'passes %j through as the whole value',
      (transition) => {
        expect(transitionStyle({ transition })).toEqual({ transition: 'none' });
      },
    );
  });

  describe('easing without duration', () => {
    it('handles easing keyword without duration (uses default timing)', () => {
      const result = transitionStyle({ transition: 'fill ease-in' });
      expect(result).toEqual({
        transition:
          'background-color var(--fill-transition, var(--transition)) ease-in',
      });
    });

    it('handles ease-in-out without duration', () => {
      const result = transitionStyle({ transition: 'radius ease-in-out' });
      expect(result).toEqual({
        transition:
          'border-radius var(--radius-transition, var(--transition)) ease-in-out',
      });
    });

    it('handles ease without duration', () => {
      const result = transitionStyle({ transition: 'color ease' });
      expect(result).toEqual({
        transition: 'color var(--color-transition, var(--transition)) ease',
      });
    });

    it('handles linear without duration', () => {
      const result = transitionStyle({ transition: 'opacity linear' });
      expect(result).toEqual({
        transition:
          'opacity var(--opacity-transition, var(--transition)) linear',
      });
    });

    it('handles step-start without duration', () => {
      const result = transitionStyle({ transition: 'opacity step-start' });
      expect(result).toEqual({
        transition:
          'opacity var(--opacity-transition, var(--transition)) step-start',
      });
    });

    it('handles step-end without duration', () => {
      const result = transitionStyle({ transition: 'opacity step-end' });
      expect(result).toEqual({
        transition:
          'opacity var(--opacity-transition, var(--transition)) step-end',
      });
    });
  });

  describe('the order of the words', () => {
    const timing = (name: string) =>
      `var(--${name}-transition, var(--transition))`;

    it.each([
      // The first time is the duration, the second is the delay.
      ['opacity ease-in 0.2s', 'opacity ease-in 0.2s'],
      ['opacity linear $t', 'opacity linear var(--t)'],
      ['opacity ease 0.2s 0.1s', 'opacity ease 0.2s 0.1s'],
      ['opacity 0.2s ease 0.1s', 'opacity 0.2s ease 0.1s'],
      ['opacity $t ease-in 0.1s', 'opacity var(--t) ease-in 0.1s'],
      ['opacity steps(4) -1s', 'opacity steps(4) -1s'],
      ['opacity ease 0 1s', 'opacity ease 0s 1s'],
      // The name can stand anywhere.
      ['0.2s opacity', 'opacity 0.2s'],
      ['ease-in fill 0.2s', 'background-color ease-in 0.2s'],
      ['.2s maxHeight ease', 'max-height .2s ease'],
      ['$t opacity', 'opacity var(--t)'],
      ['1s $$myProp', '--myProp 1s'],
      // `transition-behavior` is no time.
      [
        'display 0.2s ease 0.1s allow-discrete',
        'display 0.2s ease 0.1s allow-discrete',
      ],
      ['display allow-discrete', `display ${timing('display')} allow-discrete`],
      [
        'allow-discrete display ease',
        `display ${timing('display')} allow-discrete ease`,
      ],
    ])('reads %s', (transition, css) => {
      expect(transitionStyle({ transition })).toEqual({ transition: css });
    });

    it('gives each property of a name the same times', () => {
      expect(
        transitionStyle({ transition: 'rotate linear 0.2s 0.1s' }),
      ).toEqual({
        transition: 'transform linear 0.2s 0.1s, rotate linear 0.2s 0.1s',
      });
    });
  });

  describe('words that are no transition', () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      vi.stubEnv('NODE_ENV', 'development');
      resetStyleWarnings();
      warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      warn.mockRestore();
    });

    it.each(['0.2s', '0.3s ease', 'ease-in', '(2 * 0.1s)', '$t', '$t 0.2s'])(
      '%s has no name, so it gives nothing',
      (transition) => {
        expect(transitionStyle({ transition })).toBeNull();
        expect(warn).toHaveBeenCalledExactlyOnceWith(
          expect.stringContaining('it needs the name of a style'),
        );
        expect(
          transitionStyle({ transition: `opacity 1s, ${transition}` }),
        ).toEqual({ transition: 'opacity 1s' });
      },
    );

    it.each([
      ['opacity 1s foo', 'one name', 'opacity 1s foo'],
      ['opacity color 1s', 'one name', 'opacity color 1s'],
      ['opacity 1s ease linear', 'one easing', 'opacity 1s ease linear'],
      ['opacity 1s 2s 3s', 'two times', 'opacity 1s 2s 3s'],
      ['opacity 1s / 2s', 'no slash', 'opacity 1s 2s'],
      ['opacity 200', 'a time needs a unit', 'opacity 200'],
      ['opacity 1s ease 0.2', 'a time needs a unit', 'opacity 1s ease 0.2'],
      ['opacity 1s !important', 'without "!important"', null],
      ['fill, none', '"none" can only be the whole value', null],
      ['inherit, fill', '"inherit" can only be the whole value', null],
      [0.2 as never, 'it needs the name of a style', null],
    ])('warns about %s', (transition, message, css) => {
      const result = transitionStyle({ transition });
      if (css) expect(result).toEqual({ transition: css });
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining(message),
      );
    });

    it('has no warning for what CSS reads', () => {
      transitionStyle({
        transition:
          'fill, 1s opacity ease 2s allow-discrete, $$angle $t $d linear(0, 1)',
      });
      expect(warn).not.toHaveBeenCalled();
    });
  });

  describe('multiple transitions', () => {
    it('handles comma-separated transitions', () => {
      const result = transitionStyle({
        transition: 'fill 0.2s, radius 0.3s',
      });
      expect(result).toEqual({
        transition: ['background-color 0.2s', 'border-radius 0.3s'].join(', '),
      });
    });

    it('handles comma-separated transitions with mixed easing syntax', () => {
      const result = transitionStyle({
        transition: 'fill ease-in, radius 0.3s ease-out',
      });
      expect(result).toEqual({
        transition: [
          'background-color var(--fill-transition, var(--transition)) ease-in',
          'border-radius 0.3s ease-out',
        ].join(', '),
      });
    });

    it('keeps commas inside easing functions within their transition', () => {
      expect(
        transitionStyle({
          transition:
            'opacity 0.2s cubic-bezier(0.1, 0.2, 0.3, 1), transform 0.3s',
        }),
      ).toEqual({
        transition: [
          'opacity 0.2s cubic-bezier(0.1, 0.2, 0.3, 1)',
          'transform 0.3s',
        ].join(', '),
      });
    });

    it('recognizes steps() and linear() easing functions', () => {
      expect(
        transitionStyle({
          transition:
            'opacity 0.2s steps(4, jump-end), color 0.3s linear(0, 1)',
        }),
      ).toEqual({
        transition: [
          'opacity 0.2s steps(4, jump-end)',
          'color 0.3s linear(0, 1)',
        ].join(', '),
      });
    });

    it('does not treat prefixed easing keywords as easing', () => {
      expect(
        transitionStyle({ transition: 'opacity ease-in-invalid' }),
      ).toEqual({ transition: 'opacity ease-in-invalid' });
    });
  });

  describe('semantic name only (no timing, no easing)', () => {
    it('handles semantic name without any timing or easing', () => {
      const result = transitionStyle({ transition: 'theme' });
      expect(result).toBeDefined();
      expect(result!.transition).toContain(
        'var(--theme-transition, var(--transition))',
      );
    });
  });

  describe('non-semantic property names', () => {
    it('takes the name of an object method for a name', () => {
      expect(transitionStyle({ transition: 'constructor 1s' })).toEqual({
        transition: 'constructor 1s',
      });
    });

    it('passes through unknown names as literal CSS properties', () => {
      const result = transitionStyle({ transition: 'transform 0.3s' });
      expect(result).toEqual({
        transition: 'transform 0.3s',
      });
    });
  });

  describe('names of styles that CSS writes in another way', () => {
    it.each([
      ['svgFill', ['fill']],
      ['hide', ['display']],
      ['flow', ['flex-flow', 'grid-auto-flow']],
      ['align', ['align-items', 'align-content']],
      ['justify', ['justify-items', 'justify-content']],
      [
        'place',
        ['align-items', 'align-content', 'justify-items', 'justify-content'],
      ],
      ['gridAreas', ['grid-template-areas']],
      ['gridColumns', ['grid-template-columns']],
      ['gridRows', ['grid-template-rows']],
      ['scrollbar', ['scrollbar-color', 'scrollbar-width', 'scrollbar-gutter']],
      ['inlineSize', ['max-inline-size', 'min-inline-size', 'inline-size']],
      ['blockSize', ['max-block-size', 'min-block-size', 'block-size']],
      ['inlinePadding', ['padding-inline']],
      ['block-margin', ['margin-block']],
      ['blockInset', ['inset-block']],
      ['inlineBorder', ['border-inline']],
      ['blockScrollMargin', ['scroll-margin-block']],
      ['inlineScrollPadding', ['scroll-padding-inline']],
    ])('reads %s', (name, properties) => {
      expect(transitionStyle({ transition: `${name} 1s` })).toEqual({
        transition: properties.map((property) => `${property} 1s`).join(', '),
      });
    });

    it('keeps the name of the style in the timing token', () => {
      expect(transitionStyle({ transition: 'svgFill, fill' })).toEqual({
        transition:
          'fill var(--svg-fill-transition, var(--transition)), ' +
          'background-color var(--fill-transition, var(--transition))',
      });
    });
  });

  describe('names in camelCase', () => {
    it('gives the CSS name, timing token included', () => {
      expect(transitionStyle({ transition: 'zIndex' })).toEqual({
        transition: 'z-index var(--z-index-transition, var(--transition))',
      });
    });

    it.each([
      ['zIndex', 'z-index'],
      ['maxHeight', 'max-height'],
      ['gridTemplateColumns', 'grid-template-columns'],
      ['WebkitTextFillColor', '-webkit-text-fill-color'],
    ])('reads %s as %s', (name, cssName) => {
      for (const value of [' 0.2s ease-in', '', ' 1s, opacity 2s']) {
        expect(transitionStyle({ transition: name + value })).toEqual(
          transitionStyle({ transition: cssName + value }),
        );
      }
    });

    it('reads other capitals as CSS does', () => {
      expect(
        transitionStyle({ transition: 'Max-Height 1S Ease-In, OPACITY 1s' }),
      ).toEqual({ transition: 'max-height 1s ease-in, opacity 1s' });
    });

    it('keeps the name of a custom property', () => {
      expect(
        transitionStyle({ transition: '$$myProp 1s, ##myColor 1s' }),
      ).toEqual({ transition: '--myProp 1s, --myColor-color 1s' });
    });
  });

  describe('a time of zero', () => {
    it('has a unit, which CSS needs', () => {
      expect(
        transitionStyle({ transition: 'fill 0, opacity 1s ease 0, color 0ms' }),
      ).toEqual({
        transition: 'background-color 0s, opacity 1s ease 0s, color 0ms',
      });
    });

    it('leaves the zeros of an easing alone', () => {
      expect(
        transitionStyle({ transition: 'opacity 0 cubic-bezier(0, 0, 1, 1)' }),
      ).toEqual({ transition: 'opacity 0s cubic-bezier(0, 0, 1, 1)' });
    });
  });

  describe('CSS custom property names ($$token / ##token)', () => {
    it('handles custom property with explicit timing', () => {
      const result = transitionStyle({ transition: '--angle 0.3s' });
      expect(result).toEqual({
        transition: '--angle 0.3s',
      });
    });

    it('handles custom property without timing (no double -- prefix)', () => {
      const result = transitionStyle({ transition: '--angle' });
      expect(result).toEqual({
        transition: '--angle var(--angle-transition, var(--transition))',
      });
    });

    it('handles custom property with easing only', () => {
      const result = transitionStyle({
        transition: '--accent-color ease-in',
      });
      expect(result).toEqual({
        transition:
          '--accent-color var(--accent-color-transition, var(--transition)) ease-in',
      });
    });

    it('handles custom property with easing before the duration', () => {
      const result = transitionStyle({
        transition: '--angle ease-out 0.1s',
      });
      expect(result).toEqual({ transition: '--angle ease-out 0.1s' });
    });

    it('handles multiple custom properties', () => {
      const result = transitionStyle({
        transition: '--angle 0.3s, --accent-color ease-in',
      });
      expect(result).toEqual({
        transition: [
          '--angle 0.3s',
          '--accent-color var(--accent-color-transition, var(--transition)) ease-in',
        ].join(', '),
      });
    });
  });

  describe('deduplication via map', () => {
    it('later transitions override earlier ones for same CSS properties', () => {
      const result = transitionStyle({
        transition: 'fill 0.2s, fill 0.5s ease-out',
      });
      expect(result).toEqual({
        transition: 'background-color 0.5s ease-out',
      });
    });

    it('keeps an explicitly named property when a later group covers it', () => {
      expect(
        transitionStyle({ transition: 'opacity 120ms ease-in-out, theme' }),
      ).toEqual({
        transition: [
          'color var(--theme-transition, var(--transition))',
          'background-color var(--theme-transition, var(--transition))',
          'background-image var(--theme-transition, var(--transition))',
          'box-shadow var(--theme-transition, var(--transition))',
          'border var(--theme-transition, var(--transition))',
          'border-radius var(--theme-transition, var(--transition))',
          'outline var(--theme-transition, var(--transition))',
          'opacity 120ms ease-in-out',
        ].join(', '),
      });
    });

    it('lets a named property override an earlier group that covers it', () => {
      const result = transitionStyle({
        transition: 'theme 0.5s, opacity 120ms ease-in-out',
      });

      expect(result?.transition).toContain('opacity 120ms ease-in-out');
      expect(result?.transition).toContain('color 0.5s');
      expect(result?.transition).not.toContain('opacity 0.5s');
    });

    it('treats a semantic name that maps to one property as named', () => {
      const result = transitionStyle({ transition: 'shadow 1s, theme 0.5s' });

      expect(result?.transition).toContain('box-shadow 1s');
      expect(result?.transition).not.toContain('box-shadow 0.5s');
    });

    it('still resolves two named entries for one property last-wins', () => {
      expect(
        transitionStyle({ transition: 'opacity 1s, opacity 2s linear' }),
      ).toEqual({ transition: 'opacity 2s linear' });
    });

    it('keeps the timing of `fill` before `theme`', () => {
      expect(transitionStyle({ transition: 'fill 0.2s, theme 0.5s' })).toEqual({
        transition: [
          'color 0.5s',
          'background-image 0.5s',
          'box-shadow 0.5s',
          'border 0.5s',
          'border-radius 0.5s',
          'outline 0.5s',
          'opacity 0.5s',
          'background-color 0.2s',
        ].join(', '),
      });
    });

    // In CSS, `border` covers `border-top` too, so it has to come first.
    it.each([
      [
        'border 1s, theme 2s',
        'border-top 1s, border-right 1s, border-bottom 1s, border-left 1s, color 2s, background-color 2s, background-image 2s, box-shadow 2s, border 2s, border-radius 2s, outline 2s, opacity 2s',
      ],
      [
        'borderTop 1s, border 2s',
        'border 2s, border-right 2s, border-bottom 2s, border-left 2s, border-top 1s',
      ],
      [
        'borderTop 1s, theme 2s',
        'color 2s, background-color 2s, background-image 2s, box-shadow 2s, border 2s, border-radius 2s, outline 2s, opacity 2s, border-top 1s',
      ],
      [
        'borderColor 1s, borderTop 2s, border 3s',
        'border 3s, border-right 3s, border-bottom 3s, border-left 3s, border-color 1s, border-top 2s',
      ],
      ['rowGap 1s, gap 2s', 'gap 2s, margin 2s, row-gap 1s'],
      [
        'alignItems 1s, placeItems 2s, place 3s',
        'align-content 3s, justify-items 3s, justify-content 3s, align-items 1s, place-items 2s',
      ],
      // `all` replaces the time of the top border, and `theme` that of `all`.
      [
        'borderTop 1s, all 3s, theme 2s',
        'all 3s, color 2s, background-color 2s, background-image 2s, box-shadow 2s, border 2s, border-radius 2s, outline 2s, opacity 2s',
      ],
    ])('puts what wins last in `%s`', (transition, expected) => {
      expect(transitionStyle({ transition })).toEqual({ transition: expected });
    });
  });
});

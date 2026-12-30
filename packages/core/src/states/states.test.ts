/**
 * Tests for Advanced State Mapping functionality
 */

import { configure, resetConfig } from '../config';
import { expandDimensionShorthands } from '../parser/state-key';
import { renderStyles } from '../pipeline';
import type { Styles } from '../styles/types';
import { CUSTOM_UNITS, getGlobalParser } from '../utils/styles';
import { resetStyleWarnings } from '../utils/warnings';

import {
  clearGlobalPredefinedStates,
  createStateParserContext,
  expandTastyUnits,
  extractLocalPredefinedStates,
  extractPredefinedStateRefs,
  getGlobalPredefinedStates,
  setGlobalPredefinedStates,
} from './index';

describe('Advanced State Mapping', () => {
  beforeEach(() => {
    // Reset global state between tests
    clearGlobalPredefinedStates();
    resetConfig();
  });

  describe('Helper Functions', () => {
    describe('expandDimensionShorthands', () => {
      it('should expand w to width', () => {
        expect(expandDimensionShorthands('w < 920px')).toBe('width < 920px');
      });

      it('should expand h to height', () => {
        expect(expandDimensionShorthands('h < 600px')).toBe('height < 600px');
      });

      it('should expand is to inline-size', () => {
        expect(expandDimensionShorthands('is < 400px')).toBe(
          'inline-size < 400px',
        );
      });

      it('should expand bs to block-size', () => {
        expect(expandDimensionShorthands('bs < 400px')).toBe(
          'block-size < 400px',
        );
      });

      it('should not expand partial matches', () => {
        expect(
          expandDimensionShorthands(
            'width height inline-size block-size wrist this basic',
          ),
        ).toBe('width height inline-size block-size wrist this basic');
      });

      it('should expand every shorthand in one condition', () => {
        expect(expandDimensionShorthands('w > 1px and h > is and bs')).toBe(
          'width > 1px and height > inline-size and block-size',
        );
      });
    });

    describe('expandTastyUnits', () => {
      it('should expand x units', () => {
        expect(expandTastyUnits('40x')).toBe('320px');
      });

      it('should expand decimal x units', () => {
        expect(expandTastyUnits('12.5x')).toBe('100px');
      });

      it('should not affect other units', () => {
        expect(expandTastyUnits('920px')).toBe('920px');
      });

      // A query condition cannot read a custom property, so every unit has to
      // reach it as a literal length — not only `x`, and not as
      // `calc(var(--gap) * n)`, which @media and @container reject.
      it.each([
        ['2r', '12px'],
        ['3bw', '3px'],
        ['2ow', '6px'],
        ['1cr', '10px'],
        ['.5x', '4px'],
      ])('should expand %s to %s', (input, expected) => {
        expect(expandTastyUnits(input)).toBe(expected);
      });

      it('should expand every unit in a range condition', () => {
        expect(expandTastyUnits('40x <= width < 200r')).toBe(
          '320px <= width < 1200px',
        );
      });

      it('should leave identifiers and native units alone', () => {
        for (const condition of [
          'width < 40em',
          'width < 2rem',
          'aspect-ratio > 16/9',
          'style(--size-1x)',
          'h1x',
        ]) {
          expect(expandTastyUnits(condition)).toBe(condition);
        }
      });

      describe('with configured units', () => {
        afterEach(() => {
          getGlobalParser().setUnits(CUSTOM_UNITS);
        });

        it('should follow the configured scale', () => {
          getGlobalParser().setUnits({
            ...CUSTOM_UNITS,
            x: '4px',
            bp: '100px',
          });

          expect(expandTastyUnits('w < 40x')).toBe('w < 160px');
          expect(expandTastyUnits('w < 6bp')).toBe('w < 600px');
        });

        it('should read a unit in any case', () => {
          getGlobalParser().setUnits({ ...CUSTOM_UNITS, gridStep: '100px' });

          expect(expandTastyUnits('w < 40X')).toBe('w < 320px');
          expect(expandTastyUnits('w < 6gridStep')).toBe('w < 600px');
          expect(expandTastyUnits('w < 40EM')).toBe('w < 40EM');
        });

        it('should pass a custom-property unit through as calc()', () => {
          // Nothing literal to expand to; reported in development.
          getGlobalParser().setUnits({ ...CUSTOM_UNITS, x: 'var(--gap)' });

          expect(expandTastyUnits('w < 40x')).toBe('w < calc(40 * var(--gap))');
        });
      });
    });

    describe('units in a query', () => {
      const atRule = (condition: string) =>
        renderStyles({ color: { [`@media(${condition})`]: 'red' } }, '.t')[0]
          .atRules?.[0];

      it.each([
        ['w < 40x', 'width < 320px'],
        ['40x <= width < 80x', '320px <= width < 640px'],
        ['40x > height', 'height < 320px'],
        ['min-width: 40x', 'min-width: 320px'],
        ['max-height: 12.5x', 'max-height: 100px'],
        ['w < calc(40x - 1px)', 'width < calc(320px - 1px)'],
      ])('should expand units in a length feature: %s', (condition, css) => {
        expect(atRule(condition)).toBe(`@media (${css})`);
      });

      it('should expand units in each part of a group', () => {
        expect(atRule('(w < 40x) and (not (min-resolution: 2x))')).toBe(
          '@media ((width < 320px) and (not (min-resolution: 2x)))',
        );
      });

      it.each([
        'min-resolution: 2x',
        'max-resolution: 3x',
        'resolution: 1x',
        'resolution >= 2x',
        '2x <= resolution',
        '1x < resolution < 3x',
        'prefers-reduced-motion',
      ])('should leave a non-length feature alone: %s', (condition) => {
        expect(atRule(condition)).toBe(`@media (${condition})`);
      });
    });

    describe('extractPredefinedStateRefs', () => {
      it('should extract predefined state references', () => {
        const refs = extractPredefinedStateRefs('@mobile & @dark');
        expect(refs).toContain('@mobile');
        expect(refs).toContain('@dark');
      });

      it('should not extract built-in states', () => {
        const refs = extractPredefinedStateRefs(
          '@starting & @media(w < 920px)',
        );
        expect(refs).not.toContain('@starting');
        expect(refs).toHaveLength(0);
      });

      it('should extract user-defined states that share prefixes with built-ins', () => {
        // These should NOT be excluded just because they share prefixes with @media, @root, @own, @starting
        const refs = extractPredefinedStateRefs(
          '@medium & @medieval & @room & @owned & @starting-point',
        );
        expect(refs).toContain('@medium');
        expect(refs).toContain('@medieval');
        expect(refs).toContain('@room');
        expect(refs).toContain('@owned');
        expect(refs).toContain('@starting-point');
        expect(refs).toHaveLength(5);
      });

      it('should not extract built-in function calls', () => {
        const refs = extractPredefinedStateRefs(
          '@media(w < 600px) & @root(theme=dark) & @own(hovered)',
        );
        expect(refs).toHaveLength(0);
      });
    });
  });

  describe('Predefined States Configuration', () => {
    beforeEach(() => {
      clearGlobalPredefinedStates();
      resetConfig();
    });

    it('should set global predefined states', () => {
      setGlobalPredefinedStates({
        '@mobile': '@media(w < 920px)',
        '@dark': '@root(theme=dark)',
      });

      const states = getGlobalPredefinedStates();
      expect(states['@mobile']).toBe('@media(w < 920px)');
      expect(states['@dark']).toBe('@root(theme=dark)');
    });

    it('should merge multiple calls to setGlobalPredefinedStates', () => {
      setGlobalPredefinedStates({ '@mobile': '@media(w < 920px)' });
      setGlobalPredefinedStates({ '@dark': '@root(theme=dark)' });

      const states = getGlobalPredefinedStates();
      expect(states['@mobile']).toBe('@media(w < 920px)');
      expect(states['@dark']).toBe('@root(theme=dark)');
    });

    it('replaces an alias without a warning, as every other option', () => {
      vi.stubEnv('NODE_ENV', 'development');
      const warn = vi.spyOn(console, 'warn').mockReturnValue();
      configure({ states: { '@mobile': '@media(w < 920px)' } });
      configure({ states: { '@mobile': '@media(w < 768px)' } });

      expect(getGlobalPredefinedStates()['@mobile']).toBe('@media(w < 768px)');
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
      vi.unstubAllEnvs();
    });

    it('should reserve bare built-in names but allow shared prefixes', () => {
      setGlobalPredefinedStates({
        '@media': 'hovered',
        '@root': 'focused',
        '@media-query': '@media(w < 920px)',
        '@rooted': '@root(theme=dark)',
      });

      expect(getGlobalPredefinedStates()).toEqual({
        '@media-query': '@media(w < 920px)',
        '@rooted': '@root(theme=dark)',
      });
    });

    it.each([
      ['@layer', /can't be the name of a state alias, because/],
      ['@ancestor', /can't be the name of a state alias, because/],
      ['@starting', /can't be the name of a state alias, because/],
      ['@1x', /can't be the name of a state alias\. Write "@"/],
    ])('should warn about the name %s', (name, message) => {
      vi.stubEnv('NODE_ENV', 'development');
      const warn = vi.spyOn(console, 'warn').mockReturnValue();

      for (const define of [
        () => setGlobalPredefinedStates({ [name]: 'hovered' }),
        () =>
          expect(extractLocalPredefinedStates({ [name]: 'hovered' })).toEqual(
            {},
          ),
      ]) {
        resetStyleWarnings();
        warn.mockClear();
        define();
        expect(warn.mock.calls).toEqual([[expect.stringMatching(message)]]);
      }
      expect(getGlobalPredefinedStates()).toEqual({});

      warn.mockRestore();
      vi.unstubAllEnvs();
    });

    it('should not take an at-rule for an alias', () => {
      const styles = { '@keyframes': { a: { from: { top: 0 } } } } as Styles;

      expect(extractLocalPredefinedStates(styles)).toEqual({});
    });

    it('should keep aliases that reference other aliases', () => {
      setGlobalPredefinedStates({
        '@mobile': '@media(w < 768px)',
        '@collapsed': '@mobile & !expanded',
      });

      expect(getGlobalPredefinedStates()['@collapsed']).toBe(
        '@mobile & !expanded',
      );
    });
  });

  describe('extractLocalPredefinedStates', () => {
    it('should extract local predefined states from styles', () => {
      const styles = {
        '@mobile': '@media(w < 920px)',
        '@compact': 'compact',
        padding: '2x',
        fill: '#purple',
      };

      const localStates = extractLocalPredefinedStates(styles);
      expect(localStates['@mobile']).toBe('@media(w < 920px)');
      // '@compact' has a string value but isn't a valid predefined state definition
    });

    it('should ignore non-string values', () => {
      const styles = {
        '@mobile': '@media(w < 920px)',
        fill: { _: '#white', hovered: '#gray' },
      };

      const localStates = extractLocalPredefinedStates(styles);
      expect(localStates['@mobile']).toBe('@media(w < 920px)');
      expect(Object.keys(localStates)).toHaveLength(1);
    });

    it('should only extract own valid names', () => {
      const styles = Object.assign(
        Object.create({ '@inherited': '@media(w < 300px)' }),
        {
          '@media': 'hovered',
          '@media-query': '@media(w < 920px)',
          '@rooted': '@root(theme=dark)',
        },
      );

      expect(extractLocalPredefinedStates(styles)).toEqual({
        '@media-query': '@media(w < 920px)',
        '@rooted': '@root(theme=dark)',
      });
    });

    it('should keep aliases that reference other aliases', () => {
      expect(
        extractLocalPredefinedStates({
          '@narrow': '@mobile | @tiny',
          '@tiny': '@media(w < 300px)',
        }),
      ).toEqual({
        '@narrow': '@mobile | @tiny',
        '@tiny': '@media(w < 300px)',
      });
    });
  });

  describe('createStateParserContext', () => {
    beforeEach(() => {
      clearGlobalPredefinedStates();
      setGlobalPredefinedStates({ '@global': '@media(w < 1400px)' });
    });

    it('should create context with both local and global states', () => {
      const styles = {
        '@local': '@media(w < 600px)',
        padding: '2x',
      };

      const ctx = createStateParserContext(styles, false);
      expect(ctx.localPredefinedStates['@local']).toBe('@media(w < 600px)');
      expect(ctx.globalPredefinedStates['@global']).toBe('@media(w < 1400px)');
      expect(ctx.isSubElement).toBe(false);
    });

    it('should set isSubElement flag', () => {
      const ctx = createStateParserContext(undefined, true);
      expect(ctx.isSubElement).toBe(true);
    });
  });
});

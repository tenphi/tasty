import type { Styles } from '../styles/types';
import { CUSTOM_UNITS } from '../utils/styles';
import { resetStyleWarnings } from '../utils/warnings';

import { DEFAULT_PROPERTIES } from './defaults';

import {
  extractLocalProperties,
  getEffectiveDefinition,
  hasLocalProperties,
  inferSyntaxFromValue,
  normalizePropertyDefinition,
  parsePropertyToken,
} from './index';

describe('properties', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe('hasLocalProperties', () => {
    it('should return false when no @property defined', () => {
      const styles: Styles = { fill: '#red' };
      expect(hasLocalProperties(styles)).toBe(false);
    });

    it('should return true when @property is defined', () => {
      const styles: Styles = {
        fill: '#red',
        '@property': {
          '$my-prop': { syntax: '<number>', initialValue: '0' },
        },
      };
      expect(hasLocalProperties(styles)).toBe(true);
    });

    it('should return true even when @property is empty object', () => {
      const styles: Styles = {
        '@property': {},
      };
      expect(hasLocalProperties(styles)).toBe(true);
    });
  });

  describe('extractLocalProperties', () => {
    it('should return null when no @property defined', () => {
      const styles: Styles = { fill: '#red' };
      expect(extractLocalProperties(styles)).toBeNull();
    });

    it('should extract @property from styles', () => {
      const properties = {
        $rotation: {
          syntax: '<angle>',
          inherits: false,
          initialValue: '0deg',
        },
        '#theme': { initialValue: 'purple' },
      };
      const styles: Styles = {
        fill: '#red',
        '@property': properties,
      };

      expect(extractLocalProperties(styles)).toEqual(properties);
    });

    it('should return null for non-object @property value', () => {
      const styles = {
        // eslint-disable-next-line tasty/valid-styles-structure -- the invalid shape is the input under test
        '@property': 'invalid',
      } as unknown as Styles;

      expect(extractLocalProperties(styles)).toBeNull();
    });
  });

  describe('parsePropertyToken', () => {
    it('should parse $name token to --name', () => {
      const result = parsePropertyToken('$my-prop');
      expect(result?.cssName).toBe('--my-prop');
      expect(result?.isColor).toBe(false);
    });

    it('should parse #name token to --name-color', () => {
      const result = parsePropertyToken('#theme');
      expect(result?.cssName).toBe('--theme-color');
      expect(result?.isColor).toBe(true);
    });

    it.each(['my-prop', 'myProp', 'my_prop', '_private', 'a', 'prop123'])(
      'should accept the name %s',
      (name) => {
        expect(parsePropertyToken(`$${name}`)?.cssName).toBe(`--${name}`);
        expect(parsePropertyToken(`#${name}`)?.cssName).toBe(`--${name}-color`);
      },
    );

    it.each([
      undefined as never,
      '',
      '$',
      '#',
      '$123invalid',
      '$-starts-with-dash',
      '$has space',
      '#has.dot',
      '--my-prop',
      '--my-color',
      'my-prop',
    ])('should return null for %j, which is not a token', (token) => {
      expect(parsePropertyToken(token)).toBeNull();
    });
  });

  describe('getEffectiveDefinition', () => {
    it('should return user definition for $name tokens', () => {
      const result = getEffectiveDefinition('$rotation', {
        syntax: '<angle>',
        inherits: false,
        initialValue: '45deg',
      });

      expect(result?.cssName).toBe('--rotation');
      expect(result?.definition).toEqual({
        syntax: '<angle>',
        inherits: false,
        initialValue: '45deg',
      });
    });

    it('should auto-set syntax for #name color tokens', () => {
      const result = getEffectiveDefinition('#theme', {
        initialValue: 'purple',
      });

      expect(result?.cssName).toBe('--theme-color');
      expect(result?.definition).toEqual({
        syntax: '<color>',
        inherits: undefined,
        initialValue: 'purple',
      });
    });

    it('should default initialValue to transparent for #name tokens', () => {
      const result = getEffectiveDefinition('#accent', {});

      expect(result?.cssName).toBe('--accent-color');
      expect(result?.definition).toEqual({
        syntax: '<color>',
        inherits: undefined,
        initialValue: 'transparent',
      });
    });

    it('should allow inherits to be customized for color tokens', () => {
      const result = getEffectiveDefinition('#bg', {
        inherits: false,
        initialValue: 'white',
      });

      expect(result?.cssName).toBe('--bg-color');
      expect(result?.definition).toEqual({
        syntax: '<color>',
        inherits: false,
        initialValue: 'white',
      });
    });

    it('should ignore user syntax for color tokens (always <color>)', () => {
      const result = getEffectiveDefinition('#custom', {
        syntax: '<number>', // Should be ignored
        initialValue: 'red',
      });

      expect(result?.definition.syntax).toBe('<color>');
    });

    it('should return null and warn for a name that is not a token', () => {
      resetStyleWarnings();
      vi.stubEnv('NODE_ENV', 'development');
      const warn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => undefined);

      expect(getEffectiveDefinition('--angle', { syntax: '<angle>' })).toBe(
        null,
      );
      expect(getEffectiveDefinition('--angle', {})).toBe(null);

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        '[Tasty] The property name "--angle" is ignored. Write "$name" to register --name, or "#name" to register the color --name-color. A name starts with a letter or an underscore.',
      );
    });
  });

  describe('normalizePropertyDefinition', () => {
    it('should create consistent JSON for same properties in different order', () => {
      const def1 = { syntax: '<color>', inherits: true, initialValue: 'red' };
      const def2 = { inherits: true, initialValue: 'red', syntax: '<color>' };
      const def3 = { initialValue: 'red', syntax: '<color>', inherits: true };

      const normalized1 = normalizePropertyDefinition(def1);
      const normalized2 = normalizePropertyDefinition(def2);
      const normalized3 = normalizePropertyDefinition(def3);

      expect(normalized1).toBe(normalized2);
      expect(normalized2).toBe(normalized3);
    });

    it('should handle partial definitions', () => {
      const defSyntaxOnly = { syntax: '<color>' };
      const defInheritsOnly = { inherits: false };

      expect(normalizePropertyDefinition(defSyntaxOnly)).toBe(
        '{"syntax":"<color>"}',
      );
      expect(normalizePropertyDefinition(defInheritsOnly)).toBe(
        '{"inherits":false}',
      );
    });

    it('should ignore initialValue in comparison', () => {
      const def1 = { syntax: '<length>', initialValue: '0px' };
      const def2 = { syntax: '<length>', initialValue: '6px' };

      expect(normalizePropertyDefinition(def1)).toBe(
        normalizePropertyDefinition(def2),
      );
    });

    it('should handle empty definition', () => {
      const def = {};
      expect(normalizePropertyDefinition(def)).toBe('{}');
    });

    it('should produce different results for different syntax', () => {
      const def1 = { syntax: '<color>' };
      const def2 = { syntax: '<length>' };

      expect(normalizePropertyDefinition(def1)).not.toBe(
        normalizePropertyDefinition(def2),
      );
    });

    it('should produce different results for different inherits values', () => {
      const def1 = { inherits: true };
      const def2 = { inherits: false };

      expect(normalizePropertyDefinition(def1)).not.toBe(
        normalizePropertyDefinition(def2),
      );
    });
  });

  describe('inferSyntaxFromValue', () => {
    it('should infer <number> from bare numbers', () => {
      expect(inferSyntaxFromValue('1')).toEqual({
        syntax: '<number>',
        initialValue: '0',
      });
      expect(inferSyntaxFromValue('0.5')).toEqual({
        syntax: '<number>',
        initialValue: '0',
      });
      expect(inferSyntaxFromValue('-3')).toEqual({
        syntax: '<number>',
        initialValue: '0',
      });
    });

    it('should infer <length-percentage> from length units', () => {
      expect(inferSyntaxFromValue('10px')).toEqual({
        syntax: '<length-percentage>',
        initialValue: '0px',
      });
      expect(inferSyntaxFromValue('2rem')).toEqual({
        syntax: '<length-percentage>',
        initialValue: '0px',
      });
      expect(inferSyntaxFromValue('1em')).toEqual({
        syntax: '<length-percentage>',
        initialValue: '0px',
      });
      expect(inferSyntaxFromValue('100vw')).toEqual({
        syntax: '<length-percentage>',
        initialValue: '0px',
      });
    });

    it('should infer <length-percentage> from percent values', () => {
      expect(inferSyntaxFromValue('50%')).toEqual({
        syntax: '<length-percentage>',
        initialValue: '0px',
      });
    });

    it('should infer <angle> from angle units', () => {
      expect(inferSyntaxFromValue('45deg')).toEqual({
        syntax: '<angle>',
        initialValue: '0deg',
      });
      expect(inferSyntaxFromValue('1rad')).toEqual({
        syntax: '<angle>',
        initialValue: '0deg',
      });
      expect(inferSyntaxFromValue('0.5turn')).toEqual({
        syntax: '<angle>',
        initialValue: '0deg',
      });
    });

    it('should infer <time> from time units', () => {
      expect(inferSyntaxFromValue('300ms')).toEqual({
        syntax: '<time>',
        initialValue: '0s',
      });
      expect(inferSyntaxFromValue('1s')).toEqual({
        syntax: '<time>',
        initialValue: '0s',
      });
    });

    it('should return null for bare zero (ambiguous type)', () => {
      expect(inferSyntaxFromValue('0')).toBeNull();
      expect(inferSyntaxFromValue('+0')).toBeNull();
      expect(inferSyntaxFromValue('-0')).toBeNull();
      expect(inferSyntaxFromValue('0.0')).toBeNull();
    });

    it('should return null for non-numeric values', () => {
      expect(inferSyntaxFromValue('calc(1px + 2px)')).toBeNull();
      expect(inferSyntaxFromValue('auto')).toBeNull();
      expect(inferSyntaxFromValue('')).toBeNull();
      expect(inferSyntaxFromValue('var(--x) + 1')).toBeNull();
    });
  });
});

describe('default token properties', () => {
  // A unit pointed at its token (`units: { x: 'var(--gap)' }`) must keep the
  // built-in scale until the token is defined. `$gap` used to start at 4px,
  // which silently halved every `x` value.
  it.each([
    ['$gap', 'x'],
    ['$radius', 'r'],
    ['$border-width', 'bw'],
    ['$outline-width', 'ow'],
  ] as const)('%s starts at the `%s` unit', (token, unit) => {
    expect(DEFAULT_PROPERTIES[token].initialValue).toBe(CUSTOM_UNITS[unit]);
  });
});

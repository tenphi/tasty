import type { PropertyDefinition } from '../injector/types';
import { PropertyTypeResolver } from './property-type-resolver';

describe('PropertyTypeResolver', () => {
  let resolver: PropertyTypeResolver;
  let registered: Map<string, { syntax: string; initialValue: string }>;

  const isPropertyDefined = (name: string) => registered.has(name);
  const registerProperty = (
    name: string,
    { syntax = '', initialValue }: PropertyDefinition,
  ) => {
    registered.set(name, { syntax, initialValue: String(initialValue) });
  };

  beforeEach(() => {
    resolver = new PropertyTypeResolver();
    registered = new Map();
  });

  describe('concrete value resolution', () => {
    it('should register a number property', () => {
      resolver.scanDeclarations(
        '--scale: 1',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.get('--scale')).toEqual({
        syntax: '<number>',
        initialValue: '0',
      });
    });

    it('should register a length-percentage property from length value', () => {
      resolver.scanDeclarations(
        '--gap: 10px',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.get('--gap')).toEqual({
        syntax: '<length-percentage>',
        initialValue: '0px',
      });
    });

    it('should register an angle property', () => {
      resolver.scanDeclarations(
        '--rotation: 45deg',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.get('--rotation')).toEqual({
        syntax: '<angle>',
        initialValue: '0deg',
      });
    });

    it('should register a time property', () => {
      resolver.scanDeclarations(
        '--delay: 300ms',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.get('--delay')).toEqual({
        syntax: '<time>',
        initialValue: '0s',
      });
    });

    it('should register a length-percentage property from percentage value', () => {
      resolver.scanDeclarations(
        '--progress: 50%',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.get('--progress')).toEqual({
        syntax: '<length-percentage>',
        initialValue: '0px',
      });
    });

    it('should register --*-color properties as <color> by name pattern', () => {
      resolver.scanDeclarations(
        '--theme-color: var(--purple-color)',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.get('--theme-color')).toEqual({
        syntax: '<color>',
        initialValue: 'transparent',
      });
    });

    it('should handle multiple declarations', () => {
      resolver.scanDeclarations(
        '--scale: 1; --gap: 10px; --rotation: 45deg',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.size).toBe(3);
    });
  });

  describe('var() deferred resolution', () => {
    it('should resolve when dependency is later resolved', () => {
      // First, encounter var() reference
      resolver.scanDeclarations(
        '--a: var(--b)',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.has('--a')).toBe(false);

      // Then resolve the dependency
      resolver.scanDeclarations(
        '--b: 10px',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.get('--b')).toEqual({
        syntax: '<length-percentage>',
        initialValue: '0px',
      });
      expect(registered.get('--a')).toEqual({
        syntax: '<length-percentage>',
        initialValue: '0px',
      });
    });

    it('should handle chains longer than two', () => {
      resolver.scanDeclarations(
        '--a: var(--b)',
        isPropertyDefined,
        registerProperty,
      );
      resolver.scanDeclarations(
        '--b: var(--c)',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.size).toBe(0);

      resolver.scanDeclarations('--c: 1', isPropertyDefined, registerProperty);
      expect(registered.get('--c')).toEqual({
        syntax: '<number>',
        initialValue: '0',
      });
      expect(registered.get('--b')).toEqual({
        syntax: '<number>',
        initialValue: '0',
      });
      expect(registered.get('--a')).toEqual({
        syntax: '<number>',
        initialValue: '0',
      });
    });

    it('should not infinite loop on circular refs', () => {
      resolver.scanDeclarations(
        '--a: var(--b)',
        isPropertyDefined,
        registerProperty,
      );
      resolver.scanDeclarations(
        '--b: var(--a)',
        isPropertyDefined,
        registerProperty,
      );
      // Neither should be registered, no error thrown
      expect(registered.size).toBe(0);
    });
  });

  describe('skip already-defined properties', () => {
    it('should skip when property is already registered', () => {
      registered.set('--scale', { syntax: '<number>', initialValue: '0' });

      resolver.scanDeclarations(
        '--scale: 10px',
        isPropertyDefined,
        registerProperty,
      );
      // Should not have changed
      expect(registered.get('--scale')).toEqual({
        syntax: '<number>',
        initialValue: '0',
      });
    });
  });

  describe('complex values are skipped', () => {
    it('should skip calc expressions', () => {
      resolver.scanDeclarations(
        '--gap: calc(1px + 2px)',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.size).toBe(0);
    });

    it('should skip multiple var references', () => {
      resolver.scanDeclarations(
        '--gap: var(--a) var(--b)',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.size).toBe(0);
    });

    it('should skip non-custom properties', () => {
      resolver.scanDeclarations(
        'color: red; font-size: 16px',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.size).toBe(0);
    });

    it('should skip keyword values', () => {
      resolver.scanDeclarations(
        '--display: auto',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.size).toBe(0);
    });
  });

  describe('line-height name-based inference', () => {
    it('should register --line-height with var() as <number> | <length-percentage>', () => {
      resolver.scanDeclarations(
        '--line-height: var(--lh)',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.get('--line-height')).toEqual({
        syntax: '<number> | <length-percentage>',
        initialValue: '0',
      });
    });

    it('should register --*-line-height with var() as <number> | <length-percentage>', () => {
      resolver.scanDeclarations(
        '--heading-line-height: var(--lh)',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.get('--heading-line-height')).toEqual({
        syntax: '<number> | <length-percentage>',
        initialValue: '0',
      });
    });

    it('should use name-based type even when value is a bare number', () => {
      resolver.scanDeclarations(
        '--line-height: 1.5',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.get('--line-height')).toEqual({
        syntax: '<number> | <length-percentage>',
        initialValue: '0',
      });
    });

    it('should use name-based type even when value is a length', () => {
      resolver.scanDeclarations(
        '--body-line-height: 24px',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.get('--body-line-height')).toEqual({
        syntax: '<number> | <length-percentage>',
        initialValue: '0',
      });
    });
  });

  describe('opacity name-based inference', () => {
    it('should register --opacity with var() as <number> | <percentage>', () => {
      resolver.scanDeclarations(
        '--opacity: var(--op)',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.get('--opacity')).toEqual({
        syntax: '<number> | <percentage>',
        initialValue: '0',
      });
    });

    it('should register --*-opacity with var() as <number> | <percentage>', () => {
      resolver.scanDeclarations(
        '--bg-opacity: var(--op)',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.get('--bg-opacity')).toEqual({
        syntax: '<number> | <percentage>',
        initialValue: '0',
      });
    });

    it('should use name-based type even when value is a bare number', () => {
      resolver.scanDeclarations(
        '--opacity: 0.5',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.get('--opacity')).toEqual({
        syntax: '<number> | <percentage>',
        initialValue: '0',
      });
    });

    it('should use name-based type even when value is a percentage', () => {
      resolver.scanDeclarations(
        '--bg-opacity: 50%',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.get('--bg-opacity')).toEqual({
        syntax: '<number> | <percentage>',
        initialValue: '0',
      });
    });
  });

  describe('declaration parsing', () => {
    it('should read a value that whitespace surrounds', () => {
      // A block written without a trailing semicolon leaves the newline on the
      // last declaration, and indentation leaves it on every other one.
      resolver.scanDeclarations(
        '\n  --gap: 10px\n',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.get('--gap')).toEqual({
        syntax: '<length-percentage>',
        initialValue: '0px',
      });
    });

    it('should not read a value across a line break', () => {
      resolver.scanDeclarations(
        '--gap: 10px\nnonsense',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.has('--gap')).toBe(false);
    });

    it('should skip a declaration with no value', () => {
      // An empty custom property is not a colour, whatever its name says.
      resolver.scanDeclarations(
        '--brand-color:   ',
        isPropertyDefined,
        registerProperty,
      );
      expect(registered.has('--brand-color')).toBe(false);
    });
  });
});

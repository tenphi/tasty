/**
 * Tests for custom style handler registration via configure() and plugins.
 */
import { resetConfig } from './config';
import { renderStyles } from './pipeline';
import {
  defineHandler,
  normalizeHandlerDefinition,
  registerHandlers,
  resetHandlers,
  STYLE_HANDLER_MAP,
  styleHandlers,
} from './styles';

describe('Style Handlers Configuration', () => {
  describe('normalizeHandlerDefinition', () => {
    it('should normalize function-only definition', () => {
      const handler = ({ fill }) =>
        fill ? { 'background-color': fill } : undefined;
      const normalized = normalizeHandlerDefinition('fill', handler);

      expect(normalized.handles).toEqual(['fill']);
      expect(typeof normalized).toBe('function');
    });

    it('should use a handler from defineHandler() as it is', () => {
      const handler = defineHandler(['rowGap', 'gap'], ({ gap }) => ({ gap }));

      expect(normalizeHandlerDefinition('customGap', handler)).toBe(handler);
    });

    it.each([
      ['a list of names with a function', [['gap'], () => ({})]],
      ['a string', 'invalid'],
    ])('should reject %s', (_name, definition) => {
      expect(() =>
        normalizeHandlerDefinition('spacing', definition as never),
      ).toThrow(
        '[Tasty] Invalid handler definition for "spacing". Expected a function, or a handler from defineHandler(names, function).',
      );
    });

    it('should wrap handler to avoid mutation when same function is reused', () => {
      const sharedHandler = ({ propA, propB }) => ({
        'prop-a': propA || 'none',
        'prop-b': propB || 'none',
      });

      const normalizedA = normalizeHandlerDefinition('propA', sharedHandler);
      const normalizedB = normalizeHandlerDefinition('propB', sharedHandler);

      // Each normalized handler should be a different function
      expect(normalizedA).not.toBe(normalizedB);
      expect(normalizedA).not.toBe(sharedHandler);
      expect(normalizedB).not.toBe(sharedHandler);

      // Each should have its own names
      expect(normalizedA.handles).toEqual(['propA']);
      expect(normalizedB.handles).toEqual(['propB']);

      // Original function should not be mutated
      expect(sharedHandler).not.toHaveProperty('handles');
    });
  });

  it('registers every built-in handler under each name it handles or reads', () => {
    for (const [styleName, handlers] of Object.entries(STYLE_HANDLER_MAP)) {
      for (const handler of handlers) {
        expect([...handler.handles, ...handler.reads]).toContain(styleName);
      }
    }

    for (const handler of Object.values(styleHandlers)) {
      for (const styleName of [...handler.handles, ...handler.reads]) {
        expect(STYLE_HANDLER_MAP[styleName]).toContain(handler);
      }
      expect(handler.handles.filter((n) => handler.reads.includes(n))).toEqual(
        [],
      );
    }
  });

  describe('registerHandlers', () => {
    it('should replace the handler of the names it handles', () => {
      // Get the original handler count
      const _originalHandlers = STYLE_HANDLER_MAP['fill']?.length || 0;

      // Create a custom handler
      const customFill = defineHandler(['fill'], ({ fill }) =>
        fill ? { 'background-color': `custom-${fill}` } : undefined,
      );

      // Register it
      registerHandlers([{ handler: customFill }]);

      // Should have replaced (not appended)
      expect(STYLE_HANDLER_MAP['fill']).toHaveLength(1);
      expect(STYLE_HANDLER_MAP['fill'][0]).toBe(customFill);

      // Restore original by re-registering built-in handler
      registerHandlers([{ handler: styleHandlers.fill }]);
    });

    it('should register a handler under several names', () => {
      const multiHandler = defineHandler(
        ['propA', 'propB'],
        ({ propA, propB }) => ({
          'prop-a': propA || 'default',
          'prop-b': propB || 'default',
        }),
      );

      registerHandlers([{ handler: multiHandler }]);

      expect(STYLE_HANDLER_MAP['propA']).toEqual([multiHandler]);
      expect(STYLE_HANDLER_MAP['propB']).toEqual([multiHandler]);

      // Cleanup
      delete STYLE_HANDLER_MAP['propA'];
      delete STYLE_HANDLER_MAP['propB'];
    });
  });

  describe('styleHandlers export', () => {
    it('should export the built-in handlers with their names', () => {
      expect(styleHandlers.fill.handles).toEqual(['fill']);
      expect(styleHandlers.fill.reads).toEqual([
        'backgroundColor',
        'background',
      ]);
      expect(styleHandlers.gap.handles).toEqual(['gap', 'rowGap', 'columnGap']);
      expect(styleHandlers.gap.reads).toEqual(['display', 'flow']);
      expect(styleHandlers.border.reads).toEqual([]);
    });

    it('should allow calling handlers directly', () => {
      const result = styleHandlers.fill({ fill: '#red' });
      expect(result).toEqual({ 'background-color': 'var(--red-color)' });
    });

    it('should return null for falsy values', () => {
      const result = styleHandlers.fill({ fill: '' });
      expect(result).toBeNull();
    });
  });

  describe('custom handler integration', () => {
    it('should use custom handler in renderStyles', () => {
      // Register a custom handler that adds a prefix
      const customFill = defineHandler(['fill'], ({ fill }) => {
        if (!fill) return;
        return { 'background-color': `custom-${fill}` };
      });

      // Save original
      const originalHandler = STYLE_HANDLER_MAP['fill']?.[0];

      // Register custom
      registerHandlers([{ handler: customFill }]);

      // Render styles
      const result = renderStyles({ fill: 'blue' }, '.test');

      // Should use custom handler
      expect(result[0].declarations).toContain('custom-blue');

      // Restore original
      if (originalHandler) {
        registerHandlers([{ handler: originalHandler }]);
      }
    });

    it('should support delegating to built-in handler', () => {
      const customFill = defineHandler(['fill'], ({ fill }) => {
        if (fill?.startsWith('gradient:')) {
          return { background: fill.slice(9) };
        }
        // Delegate to built-in
        return styleHandlers.fill({ fill });
      });

      // Save original
      const originalHandler = STYLE_HANDLER_MAP['fill']?.[0];

      // Register custom
      registerHandlers([{ handler: customFill }]);

      // Test gradient path
      const gradientResult = renderStyles(
        { fill: 'gradient:linear-gradient(red, blue)' },
        '.test',
      );
      expect(gradientResult[0].declarations).toContain(
        'linear-gradient(red, blue)',
      );

      // Test delegation path
      const normalResult = renderStyles({ fill: '#purple' }, '.test');
      expect(normalResult[0].declarations).toContain('var(--purple-color)');

      // Restore original
      if (originalHandler) {
        registerHandlers([{ handler: originalHandler }]);
      }
    });
  });

  describe('resetHandlers', () => {
    it('should restore STYLE_HANDLER_MAP to initial state', () => {
      // Get original fill handler
      const _originalFillHandler = STYLE_HANDLER_MAP['fill']?.[0];

      // Register a custom handler
      const customFill = defineHandler(['fill'], ({ fill }) =>
        fill ? { 'background-color': `custom-${fill}` } : undefined,
      );
      registerHandlers([{ handler: customFill }]);

      // Verify custom handler is registered
      expect(STYLE_HANDLER_MAP['fill'][0]).toBe(customFill);

      // Reset handlers
      resetHandlers();

      // Verify original handler is restored
      expect(STYLE_HANDLER_MAP['fill'][0]).not.toBe(customFill);
      expect(STYLE_HANDLER_MAP['fill']).toEqual([styleHandlers.fill]);
    });

    it('should remove custom handlers for new style names', () => {
      // Register a handler for a new style name
      const customElevation = defineHandler(['elevation'], ({ elevation }) =>
        elevation ? { 'box-shadow': `0 ${elevation}px` } : undefined,
      );
      registerHandlers([{ handler: customElevation }]);

      // Verify custom handler is registered
      expect(STYLE_HANDLER_MAP['elevation']).toBeDefined();

      // Reset handlers
      resetHandlers();

      // Verify custom handler is removed (elevation is not a built-in style)
      expect(STYLE_HANDLER_MAP['elevation']).toBeUndefined();
    });

    it('should rebuild the same registry on repeated resets', () => {
      resetHandlers();
      const snapshot = Object.fromEntries(
        Object.entries(STYLE_HANDLER_MAP).map(([name, handlers]) => [
          name,
          handlers.map((handler) => [handler.handles, handler.reads]),
        ]),
      );

      resetHandlers();
      resetHandlers();

      expect(
        Object.fromEntries(
          Object.entries(STYLE_HANDLER_MAP).map(([name, handlers]) => [
            name,
            handlers.map((handler) => [handler.handles, handler.reads]),
          ]),
        ),
      ).toEqual(snapshot);
    });
  });

  describe('resetConfig integration', () => {
    it('should reset handlers when resetConfig is called', () => {
      // Register a custom handler
      const customFill = defineHandler(['fill'], ({ fill }) =>
        fill ? { 'background-color': `reset-test-${fill}` } : undefined,
      );
      registerHandlers([{ handler: customFill }]);

      // Verify custom handler is registered
      expect(STYLE_HANDLER_MAP['fill'][0]).toBe(customFill);

      // Reset config (which should call resetHandlers)
      resetConfig();

      // Verify handlers are restored to built-in defaults
      expect(STYLE_HANDLER_MAP['fill'][0]).not.toBe(customFill);

      // Verify built-in handler works correctly
      const result = renderStyles({ fill: '#blue' }, '.test');
      expect(result[0].declarations).toContain('var(--blue-color)');
      expect(result[0].declarations).not.toContain('reset-test-');
    });

    it('should clear pipeline cache when resetConfig is called', () => {
      // First, render with custom handler to populate cache
      const customFill = defineHandler(['fill'], ({ fill }) =>
        fill ? { 'background-color': `cached-${fill}` } : undefined,
      );
      registerHandlers([{ handler: customFill }]);

      // Render to populate cache
      const cachedResult = renderStyles({ fill: 'test-value' }, '.cache-test');
      expect(cachedResult[0].declarations).toContain('cached-test-value');

      // Reset config (should clear both handlers and cache)
      resetConfig();

      // Render same styles - should use built-in handler, not cached custom result
      const freshResult = renderStyles({ fill: 'test-value' }, '.cache-test');
      expect(freshResult[0].declarations).not.toContain('cached-');
    });
  });
});

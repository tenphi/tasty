/**
 * Tests for recipe resolution utility.
 */
import { configure, getGlobalRecipes, resetConfig } from '../config';
import type { RecipeStyles, Styles } from '../styles/types';
import { createRandom } from '../test/state-oracle';

import { mergeStyles } from './merge-styles';
import { resolveRecipes } from './resolve-recipes';

describe('resolveRecipes', () => {
  beforeEach(() => {
    resetConfig();
  });

  afterEach(() => {
    resetConfig();
  });

  // ============================================================================
  // No recipes configured
  // ============================================================================

  describe('when no recipes are configured', () => {
    it('returns the same object reference', () => {
      const styles: Styles = { padding: '2x', fill: '#purple' };
      const result = resolveRecipes(styles);
      expect(result).toBe(styles);
    });

    it('returns styles with recipe key unchanged (no global recipes)', () => {
      const styles: Styles = { recipe: 'card', padding: '2x' };
      const result = resolveRecipes(styles);
      expect(result).toBe(styles);
    });
  });

  // ============================================================================
  // Basic recipe resolution
  // ============================================================================

  describe('basic resolution', () => {
    beforeEach(() => {
      configure({
        recipes: {
          card: { padding: '4x', fill: '#surface', radius: '1r', border: true },
          elevated: { shadow: '2x 2x 4x #shadow' },
          rounded: { radius: '2r' },
        },
      });
    });

    it('returns same reference when no recipe key present', () => {
      const styles: Styles = { padding: '2x', fill: '#purple' };
      const result = resolveRecipes(styles);
      expect(result).toBe(styles);
    });

    it('resolves a single recipe', () => {
      const styles: Styles = { recipe: 'card', color: '#text' };
      const result = resolveRecipes(styles);

      expect(result).not.toBe(styles);
      expect(result).toEqual({
        padding: '4x',
        fill: '#surface',
        radius: '1r',
        border: true,
        color: '#text',
      });
      expect(result.recipe).toBeUndefined();
    });

    it('resolves multiple recipes in order', () => {
      const styles: Styles = { recipe: 'card elevated', color: '#text' };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        padding: '4x',
        fill: '#surface',
        radius: '1r',
        border: true,
        shadow: '2x 2x 4x #shadow',
        color: '#text',
      });
    });

    it('later recipes override earlier ones', () => {
      const styles: Styles = { recipe: 'card rounded' };
      const result = resolveRecipes(styles);

      // 'rounded' overrides 'card' radius
      expect(result).toEqual({
        padding: '4x',
        fill: '#surface',
        radius: '2r',
        border: true,
      });
    });

    it('component styles override recipe values', () => {
      const styles: Styles = { recipe: 'card', padding: '8x', fill: '#white' };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        padding: '8x',
        fill: '#white',
        radius: '1r',
        border: true,
      });
    });

    it('handles empty recipe string (clears recipes)', () => {
      const styles: Styles = { recipe: '', padding: '2x' };
      const result = resolveRecipes(styles);

      expect(result).toEqual({ padding: '2x' });
      expect(result.recipe).toBeUndefined();
    });

    it('handles whitespace-only recipe string', () => {
      const styles: Styles = { recipe: '   ', padding: '2x' };
      const result = resolveRecipes(styles);

      expect(result).toEqual({ padding: '2x' });
      expect(result.recipe).toBeUndefined();
    });

    it('handles recipe with extra whitespace', () => {
      const styles: Styles = { recipe: '  card   elevated  ', color: '#text' };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        padding: '4x',
        fill: '#surface',
        radius: '1r',
        border: true,
        shadow: '2x 2x 4x #shadow',
        color: '#text',
      });
    });

    it('skips an unknown recipe with a warning', () => {
      vi.stubEnv('NODE_ENV', 'development');
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation();

      const styles: Styles = { recipe: 'unknown card' };
      const result = resolveRecipes(styles);

      // Should still resolve the known recipe
      expect(result).toEqual({
        padding: '4x',
        fill: '#surface',
        radius: '1r',
        border: true,
      });
      expect(warnSpy).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('[Tasty] Recipe "unknown" not found.'),
      );

      warnSpy.mockRestore();
      vi.unstubAllEnvs();
    });
  });

  // ============================================================================
  // Sub-element recipe resolution
  // ============================================================================

  describe('sub-element recipes', () => {
    beforeEach(() => {
      configure({
        recipes: {
          card: { padding: '4x', fill: '#surface' },
          header: { preset: 'h3', color: '#primary' },
        },
      });
    });

    it('resolves recipes in sub-elements', () => {
      const styles: Styles = {
        padding: '2x',
        Title: {
          recipe: 'header',
          fontWeight: 'bold',
        },
      };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        padding: '2x',
        Title: {
          preset: 'h3',
          color: '#primary',
          fontWeight: 'bold',
        },
      });
    });

    it('resolves recipes at both top-level and sub-element', () => {
      const styles: Styles = {
        recipe: 'card',
        color: '#text',
        Title: {
          recipe: 'header',
        },
      };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        padding: '4x',
        fill: '#surface',
        color: '#text',
        Title: {
          preset: 'h3',
          color: '#primary',
        },
      });
    });

    it('returns same reference when sub-elements have no recipe', () => {
      const styles: Styles = {
        padding: '2x',
        Title: { preset: 'h3' },
      };
      const result = resolveRecipes(styles);
      expect(result).toBe(styles);
    });

    it('handles sub-element with empty recipe string', () => {
      const styles: Styles = {
        Title: {
          recipe: '',
          preset: 'h3',
        },
      };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        Title: {
          preset: 'h3',
        },
      });
    });
  });

  // ============================================================================
  // Deeper levels
  // ============================================================================

  describe.each<[string, (styles: Styles) => Styles]>([
    ['the root', (styles) => styles],
    ['a sub-element', (styles) => ({ Title: styles })],
    ['a sub-element of a sub-element', (Icon) => ({ Title: { Icon } })],
    ['three levels', (Dot) => ({ Title: { Icon: { Dot } } })],
    ['a selector key', (styles) => ({ '&::placeholder': styles })],
    [
      'a selector key of a sub-element',
      (styles) => ({ Input: { '&::placeholder': styles } }),
    ],
  ])('at %s', (_name, nest) => {
    beforeEach(() => {
      configure({
        recipes: {
          card: { padding: '4x', fill: { _: '#surface', hovered: '#hover' } },
          active: { fill: { pressed: '#pressed' } },
        },
      });
    });

    it('applies the recipes before and after the local styles', () => {
      expect(
        resolveRecipes(
          nest({
            recipe: 'card / active',
            padding: '2x',
            fill: { _: '#local', hovered: '@inherit' },
          }),
        ),
      ).toEqual(
        nest({
          padding: '2x',
          fill: { _: '#local', hovered: '#hover', pressed: '#pressed' },
        }),
      );
    });

    it('removes a recipe that names nothing', () => {
      expect(resolveRecipes(nest({ recipe: '', order: 1 }))).toEqual(
        nest({ order: 1 }),
      );
    });

    it('returns the same object without a recipe', () => {
      const styles = nest({ order: 1 });
      expect(resolveRecipes(styles)).toBe(styles);
    });

    it('keeps the styles it was given', () => {
      const styles = nest({ recipe: 'card', order: 1 });
      const before = structuredClone(styles);
      resolveRecipes(styles);
      expect(styles).toEqual(before);
    });
  });

  it('keeps the objects of sub-elements without a recipe', () => {
    configure({ recipes: { card: { padding: '4x' } } });
    const Body: Styles = { fill: { hovered: null } };
    const result = resolveRecipes({
      recipe: 'card',
      Body,
      Title: { recipe: 'card' },
    });
    expect(result.Body).toBe(Body);
  });

  // ============================================================================
  // Recipes over recipes
  // ============================================================================

  it('gives the at-rules of sub-elements to the root', () => {
    const fade = { to: { opacity: 0 } };
    const blink = { to: { opacity: 1 } };
    const size = { syntax: '<length>', initialValue: '4px' };
    const styles = {
      Panel: {
        '@keyframes': { blink },
        Icon: {
          '@keyframes': { fade, blink: fade },
          '@wide': '@media(w > 1x)',
        },
      },
    };

    expect(resolveRecipes(styles)).toEqual({
      ...styles,
      Panel: { ...styles.Panel, '@keyframes': { fade, blink } },
      '@keyframes': { fade, blink },
    });

    configure({ recipes: { sized: { '@property': { $size: size } } } });

    expect(resolveRecipes({ Icon: { recipe: 'sized' } })).toEqual({
      Icon: { '@property': { $size: size } },
      '@property': { $size: size },
    });
  });

  describe('a list of recipes', () => {
    const recipes: Record<string, RecipeStyles> = {
      card: { padding: '4x', fill: { _: '#surface', hovered: '#hover' } },
      active: { fill: { pressed: '#pressed' } },
      flat: { fill: '#flat' },
      reset: { fill: { _: '#reset', hovered: '@inherit' } },
      still: { fill: { hovered: null } },
      bare: { fill: null } as unknown as RecipeStyles,
    };

    it.each([
      'card active',
      'card active flat',
      'card flat active',
      'card reset',
      'card still',
      'card bare active',
    ])('merges "%s" as mergeStyles() does', (recipe) => {
      configure({ recipes });
      const layers = recipe.split(' ').map((name) => recipes[name] as Styles);
      const local: Styles = { fill: { focused: '#focused' } };

      expect(resolveRecipes({ recipe })).toEqual(mergeStyles(...layers));
      expect(resolveRecipes({ recipe, ...local })).toEqual(
        mergeStyles(...layers, local),
      );
      expect(resolveRecipes({ recipe: `none / ${recipe}`, ...local })).toEqual(
        mergeStyles(local, ...layers),
      );
    });

    it('fills in a style that is null, but not one that is false', () => {
      configure({ recipes });
      const local = { padding: null, fill: false } as Styles;
      expect(resolveRecipes({ recipe: 'card', ...local })).toEqual({
        padding: '4x',
        fill: false,
      });
    });

    it('puts a state where the styles over the recipe move it', () => {
      const states = { _: '#a', x: '#b', y: '#c', z: '#d' };
      configure({ recipes: { all: { fill: states } } });

      const random = createRandom(3);
      const pick = <T>(items: T[]): T =>
        items[Math.floor(random() * items.length)];
      const fill = () =>
        Object.fromEntries(
          Array.from({ length: 1 + Math.floor(random() * 3) }, () => [
            pick(['_', 'x', 'y', 'y', 'z', 'z']),
            pick([null, false, '#e', '#f', '@inherit', '@inherit']),
          ]),
        );
      const recipe = 'all';
      const nested = (style: Styles): Styles => ({ Title: { Icon: style } });

      for (let i = 0; i < 500; i++) {
        const layers = [fill(), fill(), fill()];
        const all = [{ fill: states }, ...layers.map((map) => ({ fill: map }))];
        const [, base, ...rest] = all as Styles[];
        // Not `toEqual()`, which doesn't see the order.
        const expected = JSON.stringify(mergeStyles(...(all as Styles[])).fill);
        const over = mergeStyles({ recipe, ...base }, ...rest);
        const inside = mergeStyles(
          nested({ recipe, ...base }),
          ...rest.map(nested),
        );
        const { Icon } = resolveRecipes(inside).Title as Record<string, Styles>;

        expect(JSON.stringify(resolveRecipes(over).fill)).toBe(expected);
        expect(JSON.stringify(Icon.fill)).toBe(expected);
      }
    });

    it('adds a state to the style of an earlier recipe', () => {
      configure({ recipes });
      expect(resolveRecipes({ recipe: 'card active' })).toEqual({
        padding: '4x',
        fill: { _: '#surface', hovered: '#hover', pressed: '#pressed' },
      });
    });
  });

  // ============================================================================
  // Recipe with special keys
  // ============================================================================

  describe('recipes with special keys', () => {
    it('merges recipe with @keyframes', () => {
      configure({
        recipes: {
          animated: {
            animation: 'fadeIn 0.3s',
            '@keyframes': {
              fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } },
            },
          },
        },
      });

      const styles: Styles = { recipe: 'animated', padding: '2x' };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        animation: 'fadeIn 0.3s',
        '@keyframes': {
          fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } },
        },
        padding: '2x',
      });
    });

    it('merges recipe with token definitions', () => {
      configure({
        recipes: {
          themed: {
            '#primary': 'rgb(100 50 200)',
            fill: '#primary',
          } as any,
        },
      });

      const styles: Styles = { recipe: 'themed', padding: '2x' };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        '#primary': 'rgb(100 50 200)',
        fill: '#primary',
        padding: '2x',
      });
    });
  });

  // ============================================================================
  // Edge cases
  // ============================================================================

  describe('edge cases', () => {
    it('ignores a recipe in a recipe', () => {
      configure({
        recipes: {
          card: { recipe: 'item', order: 1 },
          item: { padding: '1x' },
        },
      });
      expect(resolveRecipes({ recipe: 'card', opacity: 1 })).toEqual({
        order: 1,
        opacity: 1,
      });
    });

    beforeEach(() => {
      configure({
        recipes: {
          card: { padding: '4x' },
        },
      });
    });

    it('handles non-string recipe value gracefully', () => {
      // eslint-disable-next-line tasty/valid-styles-structure -- the wrong value is the input under test
      const styles = { recipe: 123, padding: '2x' } as unknown as Styles;
      const result = resolveRecipes(styles);

      // Non-string recipe is removed but no crash
      expect(result).toEqual({ padding: '2x' });
    });

    it('handles sub-element that is false (removal marker)', () => {
      const styles: Styles = {
        recipe: 'card',
        Title: false as any,
      };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        padding: '4x',
        Title: false,
      });
    });

    it('handles sub-element that is a primitive value', () => {
      const styles: Styles = {
        recipe: 'card',
        Title: 'some-value' as any,
      };
      const result = resolveRecipes(styles);

      // Primitive sub-element values are left as-is
      expect(result).toEqual({
        padding: '4x',
        Title: 'some-value',
      });
    });

    it('does not alter the output prototype for untrusted style keys', () => {
      const styles = JSON.parse(
        '{"__proto__":{"polluted":true},"Title":{"recipe":"card"}}',
      ) as Styles;

      const result = resolveRecipes(styles);

      expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
      expect(Object.prototype).not.toHaveProperty('polluted');
      expect(
        Object.getOwnPropertyDescriptor(result, '__proto__')?.value,
      ).toEqual({ polluted: true });
      expect(result.Title).toEqual({ padding: '4x' });
    });
  });

  // ============================================================================
  // Post-merge recipe resolution
  // ============================================================================

  describe('post-merge recipes (/ separator)', () => {
    beforeEach(() => {
      configure({
        recipes: {
          reset: { margin: 0, padding: 0 },
          input: { appearance: 'none', color: 'inherit' },
          'input-autofill': {
            preset: {
              ':-webkit-autofill': 'inherit',
            },
            '-webkit-text-fill-color': {
              _: 'currentColor',
              ':-webkit-autofill': '#primary',
            },
          },
          card: { padding: '4x', fill: '#surface' },
          elevated: { shadow: '2x 2x 4x #shadow' },
        },
      });
    });

    it('post recipe state map extends component primitive', () => {
      const styles: Styles = {
        recipe: 'reset input / input-autofill',
        preset: 't3',
      };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        margin: 0,
        padding: 0,
        appearance: 'none',
        color: 'inherit',
        preset: {
          _: 't3',
          ':-webkit-autofill': 'inherit',
        },
        '-webkit-text-fill-color': {
          _: 'currentColor',
          ':-webkit-autofill': '#primary',
        },
      });
    });

    it('post recipe state map extends component state map', () => {
      const styles: Styles = {
        recipe: 'reset input / input-autofill',
        preset: {
          _: 't3',
          ':hover': 't2',
        },
      };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        margin: 0,
        padding: 0,
        appearance: 'none',
        color: 'inherit',
        preset: {
          _: 't3',
          ':hover': 't2',
          ':-webkit-autofill': 'inherit',
        },
        '-webkit-text-fill-color': {
          _: 'currentColor',
          ':-webkit-autofill': '#primary',
        },
      });
    });

    it('base-only (no /) still works', () => {
      const styles: Styles = { recipe: 'reset card', color: '#text' };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        margin: 0,
        padding: '4x',
        fill: '#surface',
        color: '#text',
      });
    });

    it('post-only (/ post-recipe) works', () => {
      const styles: Styles = {
        recipe: '/ input-autofill',
        preset: 't3',
      };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        preset: {
          _: 't3',
          ':-webkit-autofill': 'inherit',
        },
        '-webkit-text-fill-color': {
          _: 'currentColor',
          ':-webkit-autofill': '#primary',
        },
      });
    });

    it('multiple post recipes', () => {
      const styles: Styles = {
        recipe: 'reset / card elevated',
        padding: '2x',
      };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        margin: 0,
        padding: '4x',
        fill: '#surface',
        shadow: '2x 2x 4x #shadow',
      });
    });

    it('post recipe adds new keys without affecting existing ones', () => {
      const styles: Styles = {
        recipe: 'reset / elevated',
        padding: '2x',
      };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        margin: 0,
        padding: '2x',
        shadow: '2x 2x 4x #shadow',
      });
    });

    it('none with post recipe applies only post-recipe', () => {
      const styles: Styles = {
        recipe: 'none / input-autofill',
        preset: 't3',
      };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        preset: {
          _: 't3',
          ':-webkit-autofill': 'inherit',
        },
        '-webkit-text-fill-color': {
          _: 'currentColor',
          ':-webkit-autofill': '#primary',
        },
      });
    });

    it('none without slash means no recipes at all', () => {
      const styles: Styles = { recipe: 'none', padding: '2x' };
      const result = resolveRecipes(styles);

      expect(result).toEqual({ padding: '2x' });
      expect(result.recipe).toBeUndefined();
    });

    it('none is not looked up as a recipe name', () => {
      vi.stubEnv('NODE_ENV', 'development');
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation();

      const styles: Styles = { recipe: 'none / elevated' };
      const result = resolveRecipes(styles);

      expect(result).toEqual({
        shadow: '2x 2x 4x #shadow',
      });
      expect(warnSpy).not.toHaveBeenCalled();

      warnSpy.mockRestore();
      vi.unstubAllEnvs();
    });
  });
});

// ============================================================================
// Config integration tests
// ============================================================================

describe('recipes config', () => {
  beforeEach(() => {
    resetConfig();
  });

  afterEach(() => {
    resetConfig();
  });

  it('stores and retrieves recipes', () => {
    expect(getGlobalRecipes()).toBeNull();

    configure({
      recipes: {
        card: { padding: '4x' },
      },
    });

    expect(getGlobalRecipes()).toEqual({
      card: { padding: '4x' },
    });
  });

  it('merges plugin recipes with config recipes (config wins)', () => {
    configure({
      plugins: [
        {
          name: 'test-plugin',
          recipes: {
            card: { padding: '2x' },
            elevated: { shadow: '1x 1x 2x #shadow' },
          },
        },
      ],
      recipes: {
        card: { padding: '4x' }, // Override plugin
      },
    });

    const recipes = getGlobalRecipes();
    expect(recipes).toEqual({
      card: { padding: '4x' },
      elevated: { shadow: '1x 1x 2x #shadow' },
    });
  });

  it('resets recipes on resetConfig()', () => {
    configure({
      recipes: { card: { padding: '4x' } },
    });

    expect(getGlobalRecipes()).not.toBeNull();

    resetConfig();

    expect(getGlobalRecipes()).toBeNull();
  });

  it.each([
    ['a sub-element', { padding: '2x', Title: { preset: 'h3' } }, '"Title"'],
    ['another recipe', { recipe: 'other', padding: '2x' }, '"recipe" key'],
  ])('stores a recipe with %s, with a warning', (_name, bad, problem) => {
    vi.stubEnv('NODE_ENV', 'development');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation();

    configure({ recipes: { bad: bad as any } });

    expect(getGlobalRecipes()?.bad).toBeDefined();
    expect(warnSpy).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(problem),
    );

    warnSpy.mockRestore();
    vi.unstubAllEnvs();
  });
});

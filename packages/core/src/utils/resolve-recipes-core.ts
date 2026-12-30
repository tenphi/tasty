/**
 * Recipe resolution utility.
 *
 * Resolves `recipe` style properties by looking up predefined recipe styles
 * from global configuration and merging them with the component's own styles.
 *
 * Resolution order per level (the top level and each sub-element, at any depth):
 * base_recipe_1 base_recipe_2 → component styles → post_recipe_1 post_recipe_2
 *
 * The `/` separator splits base recipes (before component styles)
 * from post recipes (after component styles). `mergeStyles()` merges all of
 * them, in this order: primitives and state maps with a `_` key fully replace;
 * state maps without a `_` key extend the existing value.
 *
 * Returns the same object reference if no recipes are present (zero overhead).
 */

import type { RecipeStyles, Styles } from '../styles/types';

import { isSelector } from './is-selector';
import { keepRemovedStates, mergeStyles } from './merge-styles';
import { isStateMap } from './read-state-map';
import { warnOnceDev } from './warnings';

interface ParsedRecipeGroups {
  base: string[] | null;
  post: string[] | null;
}

/**
 * Parse a recipe string into base and post recipe name groups.
 *
 * Syntax: `'base1 base2 / post1 post2'`
 * - Names are space-separated within each group
 * - `/` separates base (before component) from post (after component) groups
 * - `/` is optional; if absent, all names are base
 * - `none` as the sole base value means "no base recipes"
 *
 * Returns `{ base: null, post: null }` if the string is empty or invalid.
 */
function parseRecipeNames(value: unknown): ParsedRecipeGroups {
  const empty: ParsedRecipeGroups = { base: null, post: null };

  if (typeof value !== 'string') return empty;
  const trimmed = value.trim();
  if (trimmed === '') return empty;

  const slashIndex = trimmed.indexOf('/');

  if (slashIndex === -1) {
    if (trimmed === 'none') return empty;
    const names = splitNames(trimmed);
    return { base: names, post: null };
  }

  const basePart = trimmed.slice(0, slashIndex);
  const postPart = trimmed.slice(slashIndex + 1);

  return {
    base: basePart.trim() === 'none' ? null : splitNames(basePart),
    post: splitNames(postPart),
  };
}

function splitNames(s: string): string[] | null {
  const names = s.split(/\s+/).filter(Boolean);
  return names.length > 0 ? names : null;
}

/** Returns the styles of the recipes with these names. */
function getRecipes(
  names: string[] | null,
  recipes: Record<string, RecipeStyles>,
): Styles[] {
  const found: Styles[] = [];

  for (const name of names ?? []) {
    const recipeStyles = recipes[name];
    if (recipeStyles) {
      found.push(recipeStyles as Styles);
    } else {
      warnOnceDev(
        `recipe:${name}`,
        `Recipe "${name}" not found. ` +
          `Make sure it is defined in configure({ recipes: { ... } }).`,
      );
    }
  }

  return found;
}

/** Merges the recipes that `styles` names with the other styles in it. */
function applyRecipes(
  styles: Styles,
  recipes: Record<string, RecipeStyles>,
): Styles {
  const { recipe, ...rest } = styles;
  const { base, post } = parseRecipeNames(recipe);
  if (!base && !post) return rest;

  // A recipe has no sub-elements, so those of `styles` stay the same objects:
  // the keys of the caches are kept by object.
  const own: Styles = {};
  const subElements: Styles = {};
  for (const key of Object.keys(rest)) {
    if (isSelector(key)) subElements[key] = rest[key];
    // A `null` removes the value of the parent, and a recipe is no parent.
    else if (rest[key] !== null) own[key] = rest[key];
  }
  keepRemovedStates(styles, own);

  // A recipe can't apply another one.
  const { recipe: _nested, ...merged } = mergeStyles(
    ...getRecipes(base, recipes),
    own,
    ...getRecipes(post, recipes),
  );
  return { ...merged, ...subElements };
}

/**
 * Resolve all `recipe` style properties in a styles object, those of its
 * sub-elements too. The at-rules of a sub-element, such as `@keyframes`, go to
 * the root: their names are for the whole page, and only the root is read.
 *
 * @param styles - The styles object potentially containing `recipe` keys
 * @returns Resolved styles with recipe values merged in, or the original object
 *   if it has no recipes (zero overhead for the common case)
 */
export function resolveRecipesWith(
  styles: Styles,
  recipes: Record<string, RecipeStyles> | null,
): Styles {
  let result =
    recipes && 'recipe' in styles ? applyRecipes(styles, recipes) : styles;

  // Every render comes here. `for…in` makes no array of the keys.
  for (const key in styles) {
    if (!isSelector(key)) continue;
    const nested = styles[key];
    if (!nested || typeof nested !== 'object') continue;

    const resolved = resolveRecipesWith(nested as Styles, recipes);
    if (resolved !== nested) {
      if (result === styles) result = { ...styles };
      result[key] = resolved;
    }
    for (const name in resolved) {
      const rules = resolved[name];
      if (name[0] !== '@' || !isStateMap(rules)) continue;
      if (result === styles) result = { ...styles };
      result[name] = { ...rules, ...(result[name] as object) } as Styles;
    }
  }

  return result;
}

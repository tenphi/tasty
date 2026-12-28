# tasty/valid-recipe

Reports a recipe name in `recipe` that your config does not list, and a recipe that is defined or used where Tasty can't apply it.

**Presets:** error in recommended and strict. **Fix:** none.

## Why

Tasty drops a recipe it does not know, so the styles it should bring never apply.

## Examples

```js
// ✅ Valid, when tasty.config lists 'card' and 'elevated' in recipes
recipe: 'card elevated'

// ❌ Unknown recipe 'cards'
recipe: 'cards'

// ❌ Recipe "card" is not applied. In configure({ globalStyles }), write its styles instead.
configure({ globalStyles: { body: { recipe: 'card' } } });
```

## Checks

A recipe value is a space-separated list of names. A `/` separates the recipes applied after the component's own styles. `none` means no base recipes.

```text
recipe: 'card elevated'            → ['card', 'elevated']
recipe: 'reset input / autofill'   → before: ['reset', 'input'], after: ['autofill']
recipe: 'none / autofill'          → before: [], after: ['autofill']
```

Each name must be in `recipes` in `tasty.config.*`. Without `recipes` in the config, the rule doesn't check names.

In `configure()`, the rule also reports:

- a recipe with the name `none`, which means "no base recipes";
- a recipe with a sub-element or a `recipe` in it: a recipe has only styles of one element;
- a `recipe` in `globalStyles`, where recipes are not applied.

## Options

None.

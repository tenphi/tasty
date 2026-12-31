# tasty/require-default-state

Reports a state map with neither the default state `_` nor the fallback floor `__`, or with one that is `undefined` or `null`.

**Presets:** warning in recommended and strict. **Fix:** none.

**On Tasty 3**, the default state is `''` and the fallback floor is `_`. Read [the page for Tasty 3](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/require-default-state.md) instead.

## Why

Without them, the property has no value in the normal state: it applies only while one of the listed states holds. Tasty takes such a map without a warning, but it is rarely intended in a component's own styles.

Add `_`. A floor is only for a value that must survive an unknown query or selector, such as a container query without a container: [`_` or `__`](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/dsl.md#_-or-__).

## Examples

```js
// ❌ State mapping for 'fill' has no default state ('_') or fallback floor ('__').
tasty({
  styles: {
    fill: { hovered: '#blue' },
  },
});

// ❌ The state '_' of 'fill' is undefined, so it does nothing. Write false for a default state without a value.
tasty({
  styles: {
    fill: { _: undefined, hovered: '#blue' },
  },
});

// ✅ The default state '_'
tasty({
  styles: {
    fill: { _: '#white', hovered: '#blue' },
  },
});

// ✅ The fallback floor '__' gives a value in the normal state too
tasty({
  styles: {
    inset: { __: 'auto', '@(scroll-state(stuck: top))': '0 top' },
  },
});

// ✅ Extending a component: without '_', the map keeps the base's states
tasty(Button, {
  styles: {
    fill: { loading: '#yellow' },
  },
});
```

## Not reported

- `hide`: an element that no state hides is shown.
- A state with styles in it, such as `hovered: { fill: '#blue' }`: [`tasty/known-property`](known-property.md#a-name-with-styles-in-it) or [`tasty/valid-styles-structure`](valid-styles-structure.md) says where the state goes.
- A longhand with its shorthand in the same styles, such as `backgroundColor` next to `fill` or `inlinePadding` next to `padding`: the shorthand gives the default. `_: false` would turn it off.
- A map without `_` next to a `recipe`: it extends the map of the recipe.
- A style in the `styles` of a component whose `variants` set it too: the map extends the one of each variant.
- Extension layers: `tasty(Base, { styles })`, `variants`, a `styles` prop, a later `mergeStyles` argument, a recipe in `configure({ recipes })` and other partial overrides. There, a map without `_` extends the map it is merged with.
- A state map that spreads another (`{ ...BASE_STYLES.fill, hovered: '#blue' }`): the spread may bring the default state.

## Options

None.

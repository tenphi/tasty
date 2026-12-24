# tasty/require-default-state

Reports a state map without a `''` default and without a `_` fallback floor.

**Presets:** error in recommended and strict. **Fix:** none.

## Why

Without `''` or `_`, the property has no value in the normal state: it applies only while one of the listed states holds. That is rarely intended in a component's own styles.

## Examples

```js
// ❌ State mapping for 'fill' has no default state ('_') or fallback floor ('__').
tasty({
  styles: {
    fill: { hovered: '#blue' },
  },
});

// ✅ A '_' default
tasty({
  styles: {
    fill: { _: '#white', hovered: '#blue' },
  },
});

// ✅ A '__' fallback floor gives a value in the normal state too
tasty({
  styles: {
    inset: { __: 'auto', '@(scroll-state(stuck: top))': '0 auto auto auto' },
  },
});

// ✅ Extending a component: no default keeps the base's
tasty(Button, {
  styles: {
    fill: { loading: '#yellow' },
  },
});
```

## Not reported

- `hide`: an element that no state hides is shown.
- A style in the `styles` of a component whose `variants` set it too: the map extends the one of each variant.
- Extension layers: `tasty(Base, { styles })`, a `styles` prop, a later `mergeStyles` argument, a recipe in `configure({ recipes })` and other partial overrides. There, a map without `''` extends the map it is merged with.
- A state map that spreads another (`{ ...BASE_STYLES.fill, hovered: '#blue' }`): the spread may bring the default.

## Options

None.

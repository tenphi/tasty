# tasty/no-nested-state-map

Reports a state map inside another state map.

**Presets:** error in recommended and strict. **Fix:** none.

**On Tasty 3**, state maps have other keys. Read [the page for Tasty 3](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/no-nested-state-map.md) instead.

## Why

A value in a state map can't be another state map. Tasty ignores such a state. Combine the states in one key instead.

## Examples

```js
// ❌ The state "hovered" of "fill" has a state map as its value. Tasty ignores it. Write each state as a key of its own: "hovered & pressed".
fill: {
  _: '#white',
  hovered: {
    _: '#blue',
    pressed: '#red',
  },
}

// ✅ Combined states
fill: {
  _: '#white',
  hovered: '#blue',
  'hovered & pressed': '#red',
}
```

## Options

None.

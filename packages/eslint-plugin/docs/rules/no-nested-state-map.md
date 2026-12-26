# tasty/no-nested-state-map

Reports a state map inside another state map.

**Presets:** error in recommended and strict. **Fix:** none.

**On Tasty 3**, state maps have other keys. Read [the page for Tasty 3](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/no-nested-state-map.md) instead.

## Why

A state map's keys are states and its values are style values. Tasty does not read a map as a value, so the nested map renders nothing. Combine the states in one key instead.

## Examples

```js
// ❌ Nested state maps are not allowed. Use combined state keys instead.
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

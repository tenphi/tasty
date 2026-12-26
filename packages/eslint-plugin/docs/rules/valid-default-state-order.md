# tasty/valid-default-state-order

Reports a default state `_` that comes after other states, a fallback floor `__` that is not the first key, and a `_` that is redundant next to `__`.

**Presets:** warning in recommended and strict. **Fix:** autofix.

**On Tasty 3**, the default state is `''` and the fallback floor is `_`. Read [the page for Tasty 3](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/valid-default-state-order.md) instead.

## Why

The order of a state map is its priority: the last key whose condition holds wins. The default state applies when no other state does, so it goes before them. Tasty moves a misplaced one to the front, with a warning in development. The floor is under every other state, so it goes first, above `_`.

## Examples

```js
// ❌ Default state ('_') in 'fill' must be the first key in the state map.
fill: { hovered: '#blue', _: '#white' }

// ✅ After the autofix
fill: { _: '#white', hovered: '#blue' }

// ❌ Fallback floor ('__') in 'fill' must be the first key in the state map, above the default state ('_').
fill: { _: '#white', __: '#gray', hovered: '#blue' }

// ✅ After the autofix
fill: { __: '#gray', _: '#white', hovered: '#blue' }

// ❌ Default state ('_') in 'fill' is redundant when the fallback floor ('__') is the only other state.
fill: { __: '#gray', _: '#white' }

// ✅ After the autofix
fill: { __: '#gray' }
```

## Checks

1. With `_` and `__` as the only keys, `_` is removed: the value of `__` always applies.
2. A `__` that is not first moves to the top.
3. With `__` first, a `_` moves right after it.
4. Without `__`, a `_` that is not first moves to the top.

A map with a comment inside is reported without a fix.

Keys after a spread are not checked: in `{ ...BASE, hovered: '#blue', _: '#white' }`, `_` keeps the place it has in `BASE`.

## Options

None.

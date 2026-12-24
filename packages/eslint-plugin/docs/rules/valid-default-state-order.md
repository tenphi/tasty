# tasty/valid-default-state-order

Reports a `''` default that is not the first key of a state map, a `_` fallback floor that is not the first key, and a `''` that is redundant next to `_`.

**Presets:** warning in recommended and strict. **Fix:** autofix.

## Why

A state map resolves in the order it is written: the last key whose condition holds wins. The `''` default always holds, so after other states it overrides them. The `_` floor is the lowest layer of the cascade, so it goes first, above `''`.

## Examples

```js
// ❌ Default state ('_') in 'fill' must be the first key in the state map.
fill: { hovered: '#blue', _: '#white' }

// ✅ After the autofix
fill: { _: '#white', hovered: '#blue' }

// ❌ Fallback floor ('__') in 'fill' must be the first key in the state map, above the '_' default.
fill: { _: '#white', __: '#gray', hovered: '#blue' }

// ✅ After the autofix
fill: { __: '#gray', _: '#white', hovered: '#blue' }

// ❌ Default state ('_') in 'fill' is redundant when the fallback floor ('__') is the only other state.
fill: { __: '#gray', _: '#white' }

// ✅ After the autofix
fill: { __: '#gray' }
```

## Checks

1. With `''` and `_` as the only keys, `''` is removed: `_` already gives the always-on value.
2. A `_` that is not first moves to the top.
3. With `_` first, a `''` moves right after it.
4. Without `_`, a `''` that is not first moves to the top.

The fix applies one step at a time, so a map with both keys misplaced takes two `--fix` passes, which ESLint runs on its own.

## Options

None.

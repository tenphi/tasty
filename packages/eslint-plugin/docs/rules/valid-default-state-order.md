# tasty/valid-default-state-order

Reports a default state `_` that comes after other states, a fallback floor `__` that is not the first key, and a `__` that never shows.

**Presets:** warning in recommended and strict. **Fix:** autofix.

**On Tasty 3**, the default state is `''` and the fallback floor is `_`. Read [the page for Tasty 3](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/valid-default-state-order.md) instead.

## Why

The order of a state map is its priority: the last key whose condition holds wins. The default state applies when no other state does, so it goes before them. Tasty moves a misplaced one to the front, with a warning in development. The floor is under every other state, `_` included, so it goes first. With no states except `_`, it never shows.

## Examples

```js
// ❌ Style "fill" defines the default state "_" after other states.
fill: { hovered: '#blue', _: '#white' }

// ✅ After the autofix
fill: { _: '#white', hovered: '#blue' }

// ❌ Style "fill" defines the fallback floor "__" after other states.
fill: { _: '#white', __: '#gray', hovered: '#blue' }

// ✅ After the autofix
fill: { __: '#gray', _: '#white', hovered: '#blue' }

// ❌ Style "fill" has no states except "_", so the fallback floor "__" never shows.
fill: { __: '#gray', _: '#white' }

// ✅ After the autofix
fill: { _: '#white' }
```

## Checks

1. With `_` and `__` as the only keys, `__` is removed. It stays when the value of `_` is `false`, `null`, `undefined` or a variable, because it can show then.
2. A `__` that is not first moves to the top.
3. With `__` first, a `_` moves right after it.
4. Without `__`, a `_` that is not first moves to the top.

A map with a comment inside is reported without a fix.

Keys after a spread are not checked: in `{ ...BASE, hovered: '#blue', _: '#white' }`, `_` keeps the place it has in `BASE`.

## Options

None.

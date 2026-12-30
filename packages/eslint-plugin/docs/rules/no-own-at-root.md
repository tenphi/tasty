# tasty/no-own-at-root

Reports `@own(...)` in a state key of the root styles, where it is redundant.

**Presets:** warning in recommended and strict. **Fix:** autofix.

**On Tasty 3**, state maps have other keys. Read [the page for Tasty 3](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/no-own-at-root.md) instead.

## Why

`@own(...)` says "this state belongs to the sub-element itself, not to the root". At the root, the element is the root, so `@own(:hover)` means the same as `:hover`. Writing it there suggests a difference that does not exist.

## Examples

```js
// ❌ @own() is redundant outside sub-element styles.
tasty({
  styles: {
    fill: { _: '#white', '@own(:hover)': '#blue' },
  },
});

// ✅ After the autofix
tasty({
  styles: {
    fill: { _: '#white', ':hover': '#blue' },
  },
});

// ✅ In a sub-element, @own() is the sub-element's own state
tasty({
  styles: {
    Icon: {
      fill: { _: '#white', '@own(:hover)': '#blue' },
    },
  },
});
```

## Autofix

The fix unwraps every `@own(...)` term of the key and keeps a term with several states inside grouped:

| Before | After |
| --- | --- |
| `'@parent(:hover) & !@own(:hover)'` | `'@parent(:hover) & !:hover'` |
| `'@own(pin=start \| pin=end)'` | `'pin=start \| pin=end'` |
| `'@own(hovered \| focused) & active'` | `'(hovered \| focused) & active'` |
| `'@own(hovered, focused) & active'` | `'(hovered, focused) & active'` |

The rule reports without a fix when the new key already exists in the map, or when the map has a spread or a computed key that could hold it. The value would move to the place of the other key, and the place is the priority.

## Not reported

- Sub-element styles, at any depth.
- Shared style objects, such as a `const CELL_STYLES: Styles = { … }` that may be spread into a sub-element, where `@own(...)` matters. The same goes for a prop such as `inputStyles`, because its component can put it into a sub-element.
- Recipes in `configure({ recipes })`, which a sub-element can name.

## Options

None.

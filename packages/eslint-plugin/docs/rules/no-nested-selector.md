# tasty/no-nested-selector

Reports a style key that is a selector, such as `'&::before'`, `'& img'`, `'> a'`, `'&:hover'` or `'.active'`.

**Presets:** error in recommended and strict. **Fix:** autofix for a pseudo-element.

**On Tasty 3**, state maps have other keys. Read [the page for Tasty 3](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/no-nested-selector.md) instead.

## Why

The styles of such a key don't merge with a sub-element for the same element. A state in it is not a part of any state map, so Tasty can't order it with the others. Tasty warns about each such key, and ignores one that doesn't start with `&` or `.`. Name the element with a [sub-element](valid-sub-element.md), and write a state in the value of each style.

## Examples

```js
// ❌ Style key "&::before" is a selector. Write a sub-element: Before: { $: '&::before', … }.
// ❌ Style key "& img" is a selector. Write a sub-element: Name: { $: '& img', … }.
// ❌ Style key "&:hover" is a selector. Write the state in a value: fill: { ':hover': … }.
tasty({
  styles: {
    '&::before': { content: '""' },
    '& img': { width: '100%' },
    '&:hover': { fill: '#blue' },
  },
});

// ✅ A sub-element for each element, and a state map
tasty({
  styles: {
    fill: { _: '#white', ':hover': '#blue' },
    Before: { $: '&::before', content: '""' },
    Image: { $: 'img', width: '100%' },
  },
});
```

The autofix writes a pseudo-element as a sub-element. It needs the styles in place, and a name that no other key takes.

A key with `null`, `false` or `undefined` is not reported: it removes the styles that a component you extend has at that key.

## Options

None.

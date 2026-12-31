# tasty/valid-radius-shape

Reports a `radius` of one word that Tasty does not know, such as `'circle'`.

**Presets:** error in recommended and strict. **Fix:** editor suggestions.

## Why

A `radius` of one word is a shape: `round`, `ellipse`, `leaf` or `backleaf`. Tasty passes a word that it does not know on to CSS, where it is not valid, and warns about it during development.

## Examples

```js
// ✅ Valid
radius: 'round'
radius: 'ellipse'

// ❌ radius="roud": this style doesn't know "roud". Suggestion: 'round'
radius: 'roud'

// ❌ radius="none": this style doesn't know "none".
radius: 'none'

// ✅ No radius
radius: '0'
```

A word close to a shape gets an editor suggestion to replace it. [`tasty/valid-value`](valid-value.md) reports the other values, such as `'1r circle'`.

## Options

None.

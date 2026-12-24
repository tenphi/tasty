# tasty/valid-radius-shape

Reports a `radius` shape keyword Tasty does not know, such as `'circle'`.

**Presets:** error in recommended and strict. **Fix:** editor suggestions.

## Why

`radius` takes four shape keywords besides lengths. Tasty ignores any other word without a warning, so `'circle'` draws the default radius, `1r`.

## Examples

```js
// ✅ Valid
radius: 'round'
radius: 'ellipse'

// ❌ Unknown radius shape 'circle'. Valid shapes: round, ellipse, leaf, backleaf.
radius: 'circle'

// ❌ Unknown radius shape 'roud'. Valid shapes: round, ellipse, leaf, backleaf. Did you mean 'round'?
radius: 'roud'
```

## Checks

Valid shapes: `round`, `ellipse`, `leaf`, `backleaf`. A word close to one of them gets an editor suggestion to replace it.

## Options

None.

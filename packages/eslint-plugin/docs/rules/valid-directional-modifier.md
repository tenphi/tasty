# tasty/valid-directional-modifier

Reports what Tasty cannot read in a value that names sides or corners: a direction that the style does not take, and more than one value for a direction.

**Presets:** error in recommended and strict. **Fix:** none.

## Why

Most styles take `top`, `right`, `bottom` and `left`, and logical styles take `start` and `end`. Tasty ignores any other direction. A group that names directions takes one value for all of them, so `'2x 4x top right'` does not pair `2x` with `top`: Tasty ignores `4x`.

The messages are the warnings that Tasty gives during development.

## Examples

```js
// ✅ Valid
border: '1bw #red top'
padding: '2x left right'
inlinePadding: '1x start, 2x end'
blockBorder: '1bw solid #accent start'

// ❌ blockPadding="1x top": this style doesn't know "top". Its words are "start", "end".
blockPadding: '1x top'

// ❌ padding="2x 4x top right": a group with a direction takes one value.
padding: '2x 4x top right'

// ✅ One group per side
padding: '2x top, 4x right'

// ❌ padding="2x top, 4x": the group after a comma needs a direction
padding: '2x top, 4x'

// ❌ inset="dock": "dock" needs a side, such as "bottom dock".
inset: 'dock'
```

## Directions per style

| Style | Directions |
| --- | --- |
| `border`, `padding`, `margin`, `fade`, `scrollMargin`, `scrollPadding` | `top`, `right`, `bottom`, `left` |
| `radius` | `top`, `right`, `bottom`, `left`, `top-left`, `top-right`, `bottom-left`, `bottom-right` |
| `inset` | `top`, `right`, `bottom`, `left`, `dock` |
| `borderTop`, `borderRight`, `borderBottom`, `borderLeft` | None: each is the border of one side |
| Every enhanced logical style (`blockPadding`, `inlineBorder`, …) | `start`, `end` |

With `dock`, a group takes up to two values: one for the side it names, and one for the sides next to it. A group of `border` takes a width, a line style and a color.

[`tasty/valid-value`](valid-value.md) reports the values of these styles that name no direction.

## Options

None.

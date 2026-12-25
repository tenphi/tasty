# tasty/valid-boolean-property

Reports `true` on a property that has no default to apply, such as `textAlign: true` or `fill: true`. `false` is valid everywhere.

**Presets:** error in recommended and strict. **Fix:** none.

**On Tasty 3**, state maps have other keys. Read [the page for Tasty 3](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/valid-boolean-property.md) instead.

## Why

On a property with a design-system default, `true` means "use the default": `padding: true` is `1x`, `border: true` is `1bw`. Any other property has no default to use, and `textAlign: true` renders nothing.

## Examples

```js
// ✅ Valid
border: true
radius: true
padding: true
padding: false // false removes the property, on any property

// ❌ Property 'textAlign' does not accept boolean true.
textAlign: true

// ❌ The same check applies inside a state map
fill: { _: '#surface', hovered: true }
```

## Properties that take `true`

`border`, `radius`, `padding`, `margin`, `inset`, `gap`, `color`, `fade`, `outline`, `shadow`, `width`, `height`, `hide`, `preset`, `font`, `scrollbar`, `scrollMargin`, `scrollPadding`, and the enhanced logical styles (`blockSize`, `inlinePadding`, `blockBorder`, …). Each one carries its category's default: `1x` for spacing and scroll edges, `0` for inset, `1bw` for border, a reset for the sizes.

Left out on purpose:

- `fill`: it has no default color, so Tasty ignores `fill: true` and the element has no background.
- `minWidth`, `maxWidth`, `minHeight`, `maxHeight` and the logical `minBlockSize` and the like. Tasty accepts `true` there but resets the whole axis rather than the one constraint named. Write `width: true` or `blockSize: true` to ask for that.
- `align`, `justify`, `place` and their longhands, `rowGap`, `columnGap` and `fontStyle`. Tasty reads `true` there, as `center`, `1x` or `italic`, but documents no such default. Write the value: `align: 'center'`.
- Native logical CSS such as `paddingInlineStart`, which has no category default.

## Options

None.

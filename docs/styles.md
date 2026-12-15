# Style Properties Reference

All standard CSS properties are supported in Tasty and benefit from its syntax sugar: design tokens (`$name`, `#name`), custom units (`2x`, `1r`, `1bw`), color opacity (`#purple.5`), auto-calc (`(100% - 2x)`, with balanced parentheses: Tasty skips an unbalanced value with a warning), and [custom functions](dsl.md#functions-function) (`$$negative(10px)`). Values are parsed through the Tasty engine automatically.

The properties documented below have **custom handlers** with enhanced syntax. They should be **preferred** over their raw CSS equivalents because they:

- Provide concise, declarative syntax for common patterns
- Simplify overrides when extending components
- Keep style definitions predictable and composable

Other CSS properties (e.g. `opacity`, `transform`, `cursor`, `position`, `zIndex`) are passed through with standard Tasty value parsing but no special handler logic.

[`@tenphi/eslint-plugin-tasty`](getting-started.md#eslint-plugin) reports raw CSS properties that have a handler here (`prefer-shorthand-property`) and modifiers a property does not accept (`valid-directional-modifier`, `valid-radius-shape`).

---

## Recommended Props

Use these instead of their raw CSS counterparts:

| Use                                                                 | Instead of                                                                            |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `fill`                                                              | `backgroundColor`, `background`                                                       |
| `image`                                                             | `backgroundImage`                                                                     |
| `padding` (with physical direction modifiers)                       | `paddingTop`, `paddingRight`, `paddingBottom`, `paddingLeft`                          |
| `margin` (with physical direction modifiers)                        | `marginTop`, `marginRight`, `marginBottom`, `marginLeft`                              |
| Logical block/inline category styles (with `start`/`end` modifiers) | Native logical axis/edge declarations                                                 |
| `width` / `blockSize` / `inlineSize` (with `min`/`max` modifiers)   | Their separate min/max declarations when one state map is sufficient                  |
| `height` (with `min`/`max` modifiers)                               | `minHeight`, `maxHeight`                                                              |
| `border`                                                            | `borderColor`, `borderWidth`, `borderStyle`                                           |
| `radius`                                                            | `borderRadius`                                                                        |
| `flow`                                                              | `flexDirection`, `flexWrap`, `flexFlow`, `gridAutoFlow`                               |
| `flexGrow`, `flexShrink`, `flexBasis`                               | `flex` (see below)                                                                    |
| `preset`                                                            | `fontSize`, `lineHeight`, `letterSpacing`, `fontWeight`, `fontStyle`, `textTransform` |
| `font`                                                              | `fontFamily`                                                                          |
| `inset` (with direction modifiers)                                  | `top`, `right`, `bottom`, `left`                                                      |
| `scrollbar`                                                         | Raw scrollbar CSS properties                                                          |
| `userSelect`                                                        | `-webkit-user-select` (the prefix is emitted for you)                                 |

The `flex` row goes the other way, longhands over the shorthand, because `flex` resets the parts you leave out to values that are not their initial ones: `flex: '0'` sets `flex-basis: 0%`, and `flex` cannot say `flexShrink: 0` alone. The longhands also take separate state maps.

Some properties take one kind of value:

- **Value only, no color and no modifier:** `gap`, `columnGap`, `rowGap`, `opacity`, `zIndex`, `order`, `flexGrow`, `flexShrink`, `flexBasis`, `aspectRatio`, `lineClamp` and `tabSize`.
- **One color only:** `fill`, `color`, `caretColor` and `accentColor`.

---

## Layout

### `overscrollBehavior`

The native `overscrollBehavior` shorthand and its `overscrollBehaviorBlock`,
`overscrollBehaviorInline`, `overscrollBehaviorX`, and `overscrollBehaviorY`
longhands support `auto`, `contain`, `none`, and `chain`. The shorthand can set
separate X and Y values, for example `overscrollBehavior: 'chain contain'`.

`chain` allows scroll chaining to another scrollable area while suppressing
boundary effects such as bounce. It requires browser support; use a feature
query and a fallback floor when targeting browsers without it:

```jsx
overscrollBehaviorBlock: {
  _: 'auto',
  '@supports(overscroll-behavior-block: chain)': 'chain',
}
```

### `display`

Standard CSS display values. Handled together with `hide`, `textOverflow`, and `whiteSpace` for priority resolution. `overflow` has its own handler (see [Scrollbar & Overflow](#scrollbar--overflow)).

| Prop         | Values                    | Notes                                                                      |
| ------------ | ------------------------- | -------------------------------------------------------------------------- |
| `display`    | Any CSS display value     | Overridden by `hide` or multi-line `textOverflow`                          |
| `hide`       | `true` / `false`          | Shortcut for `display: none`. Highest priority                             |
| `whiteSpace` | Any CSS white-space value | Explicit value wins over the `nowrap` / `initial` that `textOverflow` sets |

### `textOverflow`

Text truncation with optional multi-line clamping.

**Syntax:** `[ellipsis|clip]` or `[ellipsis|clip] / [lines]`

| Value            | Effect                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------- |
| `"ellipsis"`     | Single-line truncation with ellipsis, sets `overflow: hidden` and `white-space: nowrap`      |
| `"ellipsis / 3"` | Multi-line clamp (3 lines) with ellipsis, sets `overflow: hidden` and `white-space: initial` |
| `"clip"`         | Single-line truncation without ellipsis, sets `overflow: hidden` and `white-space: nowrap`   |
| `"clip / 2"`     | Multi-line clip (2 lines), sets `overflow: hidden` and `white-space: initial`                |
| `"initial"`      | Reset text-overflow to initial                                                               |

Explicit `whiteSpace` overrides the default white-space set by `textOverflow`. The `overflow: hidden` comes from the `overflow` handler, which reads `textOverflow`, and wins over `overflow` and `scrollbar: 'always'`.

### `flow`

Unified direction control for flex and grid layouts.

**Syntax:** `[direction] [wrap|dense]`

**Modifiers:** `row`, `column`, `row-reverse`, `column-reverse`, `wrap`, `nowrap`, `dense`. `flow` replaces `flexDirection`, `flexWrap`, `flexFlow` and `gridAutoFlow`.

| Layout | CSS output                                  |
| ------ | ------------------------------------------- |
| Flex   | `flex-flow` (direction + wrap)              |
| Grid   | `grid-auto-flow` (direction + density)      |
| Block  | No CSS output (used by `gap` for direction) |

```jsx
flow = 'row wrap'; // flex: row wrap
flow = 'column dense'; // grid: column dense
flow = 'column'; // flex: column; or grid: column
```

### `gap`

Spacing between child elements. Adapts to layout type.

**Syntax:** `[row-gap]` or `[row-gap column-gap]`

| Value     | Effect                        |
| --------- | ----------------------------- |
| `"2x"`    | Gap of `2x`                   |
| `"1x 2x"` | Row gap `1x`, column gap `2x` |
| `true`    | Default gap (`1x`)            |
| Number    | Converted to `px`             |

For flex/grid layouts, outputs native `gap`. For block layouts, emulates gap using `margin` on children based on `flow` direction: the row gap spaces a column (`margin-bottom`), the column gap spaces a row (`margin-right`), and a wrapping flow uses both.

`rowGap` and `columnGap` work too. The `gap` handler handles them, as `padding` handles `paddingTop`, and each overrides its part of `gap`:

- **Flex and grid:** both parts go in one declaration, so `{ gap: '1x', columnGap: '2x' }` is `gap: 8px 16px`.
- **Block:** the child margins of `gap` use the part the flow runs along, longhands included, so `{ gap: '1x', rowGap: '3x' }` spaces a column by `3x`. A longhand the flow doesn't use sets its own property, so `columnGap` keeps working in a multi-column layout (`columnCount`).
- **Without `gap`**, a longhand sets its own property on any layout.
- **Keywords:** a CSS-wide keyword or `normal`, as the whole value, always sets the property itself, since margins cannot stand in for it.

The recommended way is still one `gap` with a state map, which keeps both parts in one place:

```jsx
gap: { '': '1x', '@media(w >= 640px)': '1x 2x' },
// rather than
gap: '1x',
columnGap: { '': '1x', '@media(w >= 640px)': '2x' },
```

### `padding`

Element padding with directional modifiers and multi-group support. Use **comma-separated groups** to set a base value and then override specific directions.

**Syntax:** `[value]` | `[block inline]` | `[top right bottom left]` | `[value direction...]` — comma-separated for multiple groups

**Direction modifiers:** `top`, `right`, `bottom`, `left`

**Output modifier:** `longhand` — forces output as individual CSS longhand properties (`padding-top`, `padding-right`, `padding-bottom`, `padding-left`) instead of the `padding` shorthand. Useful when children need to selectively inherit individual directions.

**One value per directional group.** A group that names direction modifiers takes **exactly one** value, applied to every direction it names. For different values per side, use comma-separated groups: `padding: '2x top, 4x right'`. Writing `padding: '2x 4x top right'` ignores `4x` and warns in development — the parser keeps values and modifiers in separate buckets, so their interleaving in the source is not recoverable and `'2x 4x top right'`, `'2x top 4x right'` and `'top 2x right 4x'` are all the same input.

A group that names _no_ direction keeps plain CSS shorthand order, which is unambiguous and unchanged.

| Value                 | Effect                                                        |
| --------------------- | ------------------------------------------------------------- |
| `"2x"`                | All sides `2x`                                                |
| `"2x 1x"`             | Top/bottom `2x`, left/right `1x`                              |
| `"2x top"`            | Top `2x`, right/bottom/left `0`                               |
| `"1x left right"`     | Left and right `1x`, top/bottom `0`                           |
| `"2x top, 4x right"`  | Top `2x`, right `4x`, bottom/left `0`                         |
| `"1x, 2x top"`        | All sides `1x`, then top overridden to `2x`                   |
| `"1x, 2x top bottom"` | Left/right `1x`, top/bottom `2x`                              |
| `"2x longhand"`       | All sides `2x`, output as 4 individual `padding-*` properties |
| `true`                | All sides `1x`                                                |
| Number                | Converted to `px`                                             |

Later comma-separated groups override earlier groups for conflicting directions.

A group with directions but no value (`padding: 'top'`) uses `1x`, the same as `padding: true`, so it follows `configure({ units })`.

Individual physical props `paddingTop`, `paddingRight`, `paddingBottom`, and `paddingLeft` are supported, but `padding` with modifiers is recommended. Use `blockPadding` or `inlinePadding` for an enhanced logical-axis shorthand; native declarations such as `paddingInlineStart` remain ordinary CSS properties. See [Logical properties](#logical-properties).

### `margin`

Element margin. Same syntax, modifiers, and multi-group support as `padding`.

**Syntax:** `[value]` | `[block inline]` | `[top right bottom left]` | `[value direction...]` — comma-separated for multiple groups

**Direction modifiers:** `top`, `right`, `bottom`, `left`

**Output modifier:** `longhand` — forces output as individual CSS longhand properties (`margin-top`, etc.) instead of the `margin` shorthand.

The [one-value-per-directional-group rule](#padding) from `padding` applies here too.

| Value                              | Effect                                |
| ---------------------------------- | ------------------------------------- |
| `"2x"`                             | All sides `2x`                        |
| `"2x 1x"`                          | Top/bottom `2x`, left/right `1x`      |
| `"2x top"`                         | Top `2x`, right/bottom/left `0`       |
| `"2x top, 4x right"`               | Top `2x`, right `4x`, bottom/left `0` |
| `"auto left right, 1x top bottom"` | Left/right `auto`, top/bottom `1x`    |
| `true`                             | All sides `1x`                        |
| Number                             | Converted to `px`                     |

Later comma-separated groups override earlier groups for conflicting directions.

Individual physical props `marginTop`, `marginRight`, `marginBottom`, and `marginLeft` are supported, but `margin` with modifiers is recommended. Use `blockMargin` or `inlineMargin` for an enhanced logical-axis shorthand; native declarations such as `marginInlineStart` remain ordinary CSS properties. See [Logical properties](#logical-properties).

### `width`

Element width with min/max control. One, two, or three values set `min-width`, `width`, and `max-width` together.

**Positional syntax:**

| Value                   | min-width | width  | max-width |
| ----------------------- | --------- | ------ | --------- |
| `"10x"`                 | initial   | `10x`  | initial   |
| `"1x 10x"`              | `1x`      | auto   | `10x`     |
| `"1x 5x 10x"`           | `1x`      | `5x`   | `10x`     |
| `"0 100% 800px"`        | `0`       | `100%` | `800px`   |
| `"initial 100% 1400px"` | initial   | `100%` | `1400px`  |

**Modifier syntax:**

| Value           | min-width     | width         | max-width     |
| --------------- | ------------- | ------------- | ------------- |
| `"min 2x"`      | `2x`          | auto          | initial       |
| `"max 100%"`    | initial       | auto          | `100%`        |
| `"fixed 200px"` | `200px`       | `200px`       | `200px`       |
| `"min"`         | `1x`          | auto          | initial       |
| `"max"`         | initial       | auto          | `100%`        |
| `"fixed"`       | `max-content` | `max-content` | `max-content` |

**Keywords:** `stretch`, `max-content`, `min-content`, `fit-content`

| Value       | Effect                                                                                                                                                    |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `"stretch"` | Fill the available space, margins included. Emitted with `-webkit-fill-available` and `-moz-available` fallbacks for engines without the standard keyword |
| `true`      | Reset to `auto` / `initial` / `initial`                                                                                                                   |
| Number      | Converted to `px`                                                                                                                                         |

Separate `minWidth` and `maxWidth` props are supported and override values from the `width` syntax.

### `height`

Element height. Same syntax, modifiers, keywords, and positional patterns as `width`, including `stretch`.

Separate `minHeight` and `maxHeight` props are supported and override values from the `height` syntax.

### `inset`

Positioning offsets with directional modifiers and multi-group support. Same directional syntax as `padding`.

**Syntax:** `[value]` | `[block inline]` | `[top right bottom left]` | `[value direction...]` — comma-separated for multiple groups

**Direction modifiers:** `top`, `right`, `bottom`, `left`

The [one-value-per-directional-group rule](#padding) from `padding` applies here too, with `dock`
as the single exception.

**`dock` modifier:** pins the named edge and spans its full length, by also applying the value
to the two perpendicular sides. `inset: 'bottom dock'` gives `inset: auto 0 0 0` — anchored to
the bottom, full width. Without a direction, `dock` fills every side.

`dock` is the one place a directional group takes **two** values: the first insets the named
edge, the second the sides it spans. `inset: '2x 4x bottom dock'` pins the bottom at `2x` and
insets the sides by `4x`. A third value, or a second value without `dock`, is ignored and warns
in development. With several directions the first value applies to each named edge and the
second to every side they span.

**Output modifier:** `longhand` — forces output as individual CSS properties (`top`, `right`, `bottom`, `left`) instead of the `inset` shorthand.

| Value                 | Effect                                                            |
| --------------------- | ----------------------------------------------------------------- |
| `"0"`                 | All sides `0`                                                     |
| `"2x top"`            | Top `2x`, right/bottom/left `auto`                                |
| `"1x left right"`     | Left and right `1x`, top/bottom `auto`                            |
| `"0, 2x top"`         | All sides `0`, then top overridden to `2x`                        |
| `"0 longhand"`        | All sides `0`, output as individual `top`/`right`/`bottom`/`left` |
| `true`                | All sides `0`                                                     |
| `"bottom dock"`       | Bottom/left/right `0`, top `auto` — bottom-anchored, full width   |
| `"right dock"`        | Right/top/bottom `0`, left `auto` — right-anchored, full height   |
| `"2x bottom dock"`    | Bottom/left/right `2x`, top `auto`                                |
| `"2x 4x bottom dock"` | Bottom `2x`, left/right `4x`, top `auto`                          |
| `"dock"`              | All sides `0`                                                     |

Later comma-separated groups override earlier groups for conflicting directions.

Individual physical props `top`, `right`, `bottom`, and `left` are supported. When only those props are used (without `inset`), individual CSS properties are output for correct cascade behavior with state overrides. Use `blockInset` or `inlineInset` for logical axes; native declarations such as `insetInlineStart` remain ordinary CSS properties.

### Logical properties

Tasty provides one enhanced handler for each logical axis/category pair. Each handler emits native logical CSS instead of converting values to `top`, `right`, `bottom`, `left`, `width`, or `height`. The browser therefore resolves `block`, `inline`, `start`, and `end` from the element's `writingMode` and `direction`.

```jsx
styles: {
  direction: 'rtl',
  inlinePadding: '1x start, 2x end',
  inlineBorder: '1bw solid #accent start',
  blockInset: '0 end',
}
```

An axis handler accepts one value for both edges or two values in logical **start/end** order. Use `start` and `end` modifiers, with comma-separated groups for different edge values. Unspecified padding, margin, and scroll edges reset to `0`; unspecified inset edges reset to `auto`. The `longhand` modifier emits the two native start/end declarations.

| Category       | Block axis           | Inline axis           |
| -------------- | -------------------- | --------------------- |
| Size           | `blockSize`          | `inlineSize`          |
| Padding        | `blockPadding`       | `inlinePadding`       |
| Margin         | `blockMargin`        | `inlineMargin`        |
| Inset          | `blockInset`         | `inlineInset`         |
| Scroll margin  | `blockScrollMargin`  | `inlineScrollMargin`  |
| Scroll padding | `blockScrollPadding` | `inlineScrollPadding` |
| Border         | `blockBorder`        | `inlineBorder`        |

`blockSize` and `inlineSize` use the same enhanced one/two/three-value and `min`/`max`/`fixed` syntax as `width`. Separate `minBlockSize`, `maxBlockSize`, `minInlineSize`, and `maxInlineSize` declarations override constraints produced by that shorthand.

`blockBorder` and `inlineBorder` use the same width/style/color parsing and defaults as `border`, including `1bw`, color tokens, and `true`. Logical padding, margin, scroll margin, and scroll padding default to `1x` for `true`; logical inset defaults to `0`.

Native logical CSS names—such as `paddingInlineStart`, `borderBlockColor`, and `borderStartStartRadius`—remain available as ordinary CSS properties. They support Tasty tokens and units through the normal value parser, but do not get category defaults or directional shorthand behavior.

The physical `scrollMargin` and `scrollPadding` shorthands support the same values and physical direction modifiers as `padding`. Their logical counterparts stay in separate axis handlers.

`writingMode`, `direction`, and `textOrientation` are standard CSS control properties. They use Tasty's normal value parser and need no special handler.

Avoid setting physical and logical declarations that resolve to the same edge in one style block. Tasty keeps them separate and lets the native CSS cascade resolve the overlap, whose result also depends on writing mode and direction.

---

## Color & Background

### `fill`

Background color with design token support. Preferred over `backgroundColor` and `background`.

**Syntax:** `[color]`

| Value                                           | Effect                                                                                              |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `"#purple"`                                     | Token-based background color                                                                        |
| `"#purple.10"`                                  | Token color at 10% opacity                                                                          |
| `"#surface+#dark.04"`                           | `#dark` at 4% opacity over `#surface`, as one color — see [Compound colors](dsl.md#compound-colors) |
| `"rgb(255 128 0)"`                              | CSS color value                                                                                     |
| `"color-mix(in oklab, #primary 50%, #surface)"` | CSS color function — see [CSS Color Functions](dsl.md#css-color-functions)                          |

#### Overlays

An overlay over a base color is a [compound color](dsl.md#compound-colors), with an opaque overlay token and its opacity in the suffix:

```jsx
fill: { '': '#surface', hovered: '#surface+#dark.04', pressed: '#surface+#dark.08' }
// hovered → background-color: color-mix(in srgb, var(--dark-color) 4%, var(--surface-color));
```

The result is one `background-color`, so contrast checkers can read it, it transitions like any other color, and an `image` on the same element stays the only `background-image` layer.

#### Two colors separated by a space (deprecated)

`fill: '#surface #dark.04'` paints the first color as `background-color` and the second as a `linear-gradient()` layer over it, through the `--tasty-second-fill-color` custom property. It still works, with a development warning, and is going away in the next major version: contrast checkers can't see through a `background-image`, so axe-core reports every text node over the layer as _incomplete_.

Put a `+` where the space is:

| Before                                                   | After                                                                                                  |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `'#surface #dark.04'`                                    | `'#surface+#dark.04'`                                                                                  |
| `'#surface #clear'`                                      | `'#surface'`                                                                                           |
| `'#surface #accent'` (an opaque overlay)                 | `'#accent'`                                                                                            |
| `'#base #overlay'` (a token holding a translucent color) | `'#base+#overlay.$overlay-alpha'`, with `#overlay` opaque and `$overlay-alpha` its opacity as a number |

The rewrites are exact when the overlay token is opaque. A state map no longer needs the same two-color shape in every state to transition smoothly: every state is now a plain background color.

If an overlay has to stay a translucent token, draw the layer yourself with `fill: '#base', image: 'linear-gradient(#overlay, #overlay)'`. Contrast checkers can't read that either.

#### Two colors mixed with a comma (deprecated)

`fill: '#dark 4%, #surface'` mixes the two colors in sRGB, as the arguments of `color-mix()`: `color-mix(in srgb, var(--dark-color) 4%, var(--surface-color))`. It still works, with a development warning, and is going away in the next major version. A compound color is the same mix, in every color slot, and `color-mix()` itself covers what a compound can't write. `tasty/prefer-fill-mix` in [`@tenphi/eslint-plugin-tasty`](https://github.com/tenphi/eslint-plugin-tasty) rewrites each mix to the same color.

| Before                                                              | After                                                                                                                                   |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `'#dark 4%, #surface'`, `'#surface, #dark 4%'`                      | `'#surface+#dark.04'`                                                                                                                   |
| `'#accent 10%, #surface+#dark.04'`                                  | `'#surface+#dark.04+#accent.1'`                                                                                                         |
| `'#dark $hover-weight, #surface'` (a percentage)                    | `'#surface+#dark.$hover-alpha'`, with `$hover-alpha` the opacity as a number — or `'color-mix(in srgb, #dark $hover-weight, #surface)'` |
| `'#dark, #surface'`, `'rgb(0 0 0) 4%, #surface'`, and any other mix | `'color-mix(in srgb, #dark, #surface)'` — the same parts, in `color-mix()`                                                              |
| `'#dark.04, #surface'` (a translucent part without a percentage)    | `'#surface+#dark.04'`                                                                                                                   |

Every rewrite but the last row's is the same color. `'#dark.04, #surface'` mixed a translucent color in by half and came out 52% opaque, so its rewrite paints what it was most likely meant to: `#dark` at 4% over `#surface`.

There is no default fill color, so `fill: true` is ignored with a development warning. Use `false` for no fill.

**Related deprecated props:** `backgroundColor` (use `fill`), `background` (overrides all background props when set — avoid).

### `image`

Background image. Preferred over `backgroundImage`.

**Syntax:** Any CSS background-image value (parsed for token support).

```jsx
image = 'url(/path/to/image.png)';
image = 'linear-gradient(to right, #purple, #danger)';
```

Other background props (`backgroundPosition`, `backgroundSize`, `backgroundRepeat`, `backgroundAttachment`, `backgroundOrigin`, `backgroundClip`) are supported as separate props with standard Tasty value parsing.

### `color`

Text color with design token support.

**Syntax:** Color token, CSS color, `true`, or fallback syntax

| Value                         | Effect                                                                                                                |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `"#purple"`                   | Token-based text color                                                                                                |
| `"#purple.5"`                 | Token at 50% opacity                                                                                                  |
| `"#current"`                  | Current inherited color                                                                                               |
| `"#current.5"`                | Current inherited color at 50% opacity                                                                                |
| `"(#primary, #secondary)"`    | Fallback: use `#primary`, fall back to `#secondary`                                                                   |
| `"light-dark(#dark, #light)"` | CSS color function — see [CSS Color Functions](dsl.md#css-color-functions)                                            |
| `"#ddd"`                      | Hex literal, read as the `#ddd` token with the literal as fallback: `var(--ddd-color, #ddd)`, as in every color style |
| `true`                        | `currentColor`                                                                                                        |

Also sets `$current-color` to the same color, for anything that needs the
inherited color as a color rather than as the `currentcolor` keyword. Every color
publishes it, not just a named token, so a reader below always takes the nearest
`color` rather than the nearest _token_ color. A value that already reads the
inherited color — `#current` itself, a `#current` fade, a bare `currentColor` —
is not republished: resolving it a second time one level down would fade it
twice, and the variable into itself is a self-reference. `#current` does not go
through it; it is the keyword.

### `svgFill`

SVG fill color. Same color token syntax as `fill` and `color`. Outputs the native CSS `fill` property.

```jsx
svgFill = '#purple.10';
svgFill = '#current';
```

---

## Border & Outline

### `border`

Border shorthand with directional and multi-group support. Use **comma-separated groups** to set different values per direction — this is the recommended approach for directional borders.

**Syntax:** `[width] [style] [color] [directions...]` — comma-separated for multiple groups

**Defaults:** width = `1bw`, style = `solid`, color = `#border`, which is the text color (`currentColor`) until your tokens define `#border`

**Styles:** `none`, `hidden`, `dotted`, `dashed`, `solid`, `double`, `groove`, `ridge`, `inset`, `outset`

**Direction modifiers:** `top`, `right`, `bottom`, `left`

**Output modifier:** `longhand` — forces output as individual CSS properties (`border-top`, `border-right`, `border-bottom`, `border-left`) instead of the `border` shorthand. Useful when children need to selectively inherit individual sides.

| Value                                          | Effect                                                                                              |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `true`                                         | Default border (`1bw solid #border`) on all sides                                                   |
| `"2bw dashed #purple"`                         | All sides: 2bw dashed purple                                                                        |
| `"2bw top"`                                    | Top only: 2bw solid `#border`, others: 0                                                            |
| `"dotted #danger left right"`                  | Left/right: 1bw dotted `#danger`, others: 0                                                         |
| `"1bw longhand"`                               | All sides: 1bw solid `#border`, output as 4 individual `border-*` properties                        |
| `"1bw #red, 2bw #blue top"`                    | All sides: 1bw solid `#red`, top overridden to 2bw solid `#blue`                                    |
| `"1bw, dashed top bottom, #purple left right"` | Base: 1bw solid `#border`, top/bottom: 1bw dashed `#border`, left/right: 1bw solid `#purple`        |
| `"1bw CanvasText"`                             | All sides: 1bw solid in the system color `CanvasText` (see [Color keywords](dsl.md#color-keywords)) |

Later comma-separated groups override earlier groups for conflicting directions.

A directional group without a width (`'dotted left'`) uses `1bw`, the same as `border: true`, so it follows `configure({ units })`.

### `radius`

Border radius with shape presets and directional modifiers.

**Syntax:** `[value] [modifiers...]` | `[shape]` | `true`

**Shapes:**

| Shape        | Effect                                 |
| ------------ | -------------------------------------- |
| `"round"`    | Fully rounded (`9999rem`)              |
| `"ellipse"`  | Circular (`50%`)                       |
| `"leaf"`     | Asymmetric: sharp, round, sharp, round |
| `"backleaf"` | Asymmetric: round, sharp, round, sharp |
| `"inherit"`  | Inherit border-radius from parent      |

**Edge modifiers:** `top`, `right`, `bottom`, `left` — rounds the _pair_ of corners along that edge.

**Corner modifiers:** `top-left`, `top-right`, `bottom-right`, `bottom-left` — rounds a single corner.
Use these when an edge modifier would round one corner too many. Edge and corner modifiers combine
(`radius: 'top bottom-right'`).

**Output modifier:** `longhand` — forces output as individual CSS longhand properties (`border-top-left-radius`, `border-top-right-radius`, `border-bottom-right-radius`, `border-bottom-left-radius`) instead of the `border-radius` shorthand. Useful when children need to selectively inherit individual corners via `radius: 'inherit left'`.

| Value                | Effect                                                                                             |
| -------------------- | -------------------------------------------------------------------------------------------------- |
| `"2r"`               | All corners `2r`                                                                                   |
| `true`               | All corners `1r`                                                                                   |
| `"round"`            | All corners `9999rem` (pill shape)                                                                 |
| `"1r top"`           | Top-left and top-right `1r`, bottom-left and bottom-right `0`                                      |
| `"leaf"`             | Alternating sharp/round corners (top-left `0`, top-right `1r`, bottom-right `0`, bottom-left `1r`) |
| `"backleaf"`         | Inverse leaf (top-left `1r`, top-right `0`, bottom-right `1r`, bottom-left `0`)                    |
| `"1r longhand"`      | All corners `1r`, output as 4 individual `border-*-radius` properties                              |
| `"inherit"`          | All corners inherit from parent (`border-radius: inherit`)                                         |
| `"inherit right"`    | Right corners inherit from parent (uses longhand properties)                                       |
| `"top-right"`        | Top-right corner `1r`, every other corner `0`                                                      |
| `"4px top-left"`     | Top-left corner `4px`, every other corner `0`                                                      |
| `"top bottom-right"` | Both top corners and bottom-right `1r`, bottom-left `0`                                            |

A value-less corner group (`'top-right'`, `'top bottom-right'`) uses `1r`, the same as `radius: true`, so it follows `configure({ units })`.

### `outline`

Outline with inline offset support.

**Syntax:** `[width] [style] [color] / [offset]`

**Defaults:** width = `1ow`, style = `solid`, color = `#outline`, which is the text color (`currentColor`) until your tokens define `#outline`

**Styles:** Same as `border` (`none`, `dotted`, `dashed`, `solid`, etc.)

| Value                  | Effect                                     |
| ---------------------- | ------------------------------------------ |
| `true`                 | Default outline (`1ow solid #outline`)     |
| `"2ow dashed #purple"` | 2ow dashed `#purple` outline               |
| `"2ow #danger / 1x"`   | 2ow solid `#danger` outline with 1x offset |
| `"2ow / 1x"`           | 2ow solid `#outline` with 1x offset        |
| `0`                    | No outline                                 |

The `/` separator separates outline from offset. A separate `outlineOffset` prop is also supported but the slash syntax takes precedence.

### `shadow`

Box shadow. Supports multiple shadows comma-separated.

**Syntax:** `[inset] [x] [y] [blur] [spread] [color]`

| Value                      | Effect                                                                                 |
| -------------------------- | -------------------------------------------------------------------------------------- |
| `true`                     | Default shadow (uses `var(--shadow)` — define a `$shadow` token in your design system) |
| `"1x .5x .5x #dark.50"`    | Custom shadow with Tasty units/colors                                                  |
| `"0 1x 2x #dark.20"`       | Standard shadow                                                                        |
| `"inset 0 1x 2x #dark.10"` | Inset shadow                                                                           |

Multiple shadows: `shadow="1x 1x 2x #dark.20, inset 0 0 4x #dark.10"`

---

## Typography

### `preset`

Typography preset that sets font-size, line-height, letter-spacing, font-weight, font-style, text-transform, and font-family (unless `font` or `fontFamily` is set) from named design tokens. It also sets the `--bold-font-weight` and `--icon-size` variables that `strong` and `icon` read.

**Syntax:** `name`, `name / modifier...`, or `modifier...` (shorthand)

Preset names are project-specific (e.g. `h1`–`h6`, `t1`–`t4`, `p1`–`p4`). Register them for autocomplete by augmenting `TastyPresetNames`. A preset is a name, never a `$name`: Tasty ignores a custom property there and warns. `preset: true` inherits every font value from the parent. To define presets, see [Typography](typography.md).

Use `/` to separate the preset name from one or more space-separated modifiers. When modifiers are used alone (without a name), the preset name defaults to `inherit`. Modifiers can be combined freely because they target different properties.

**Modifiers:**

| Modifier             | Effect                                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| `strong` (or `bold`) | Sets `font-weight` to bold (from `$bold-font-weight` token, `700` until your tokens define it) |
| `italic`             | Sets `font-style: italic`                                                                      |
| `icon`               | Sets font-size and line-height to icon size                                                    |
| `tight`              | Sets line-height equal to font-size                                                            |
| `normal`             | Sets `line-height: normal`                                                                     |

```jsx
preset = 'h1'; // heading 1
preset = 'h2 / strong'; // bold heading 2
preset = 'h2 / strong italic'; // bold + italic heading 2
preset = 't3 / italic'; // italic text 3
preset = 't2 / strong tight'; // bold text 2 with tight line-height
preset = 'bold'; // inherit preset with bold (shorthand)
preset = 'bold italic'; // inherit preset with bold + italic (shorthand)
```

Individual typography props (`fontSize`, `lineHeight`, `letterSpacing`, `fontWeight`, `fontStyle`, `textTransform`) can be used alongside `preset` to override specific values, but using `preset` alone is recommended.

### `font`

Font family with design-system fallback. Preferred over `fontFamily`.

| Value          | Effect                                                                                |
| -------------- | ------------------------------------------------------------------------------------- |
| `"monospace"`  | Monospace stack from `$font-mono`, falling back to the built-in `$font-mono-fallback` |
| `true`         | Default sans stack from `$font-sans`, falling back to `$font-sans-fallback`           |
| `"CustomFont"` | Custom font followed by the `$font-sans` stack                                        |

`fontFamily` is supported as a direct pass-through without fallback logic.

---

## Alignment

Use the individual CSS properties (`alignItems`, `alignContent`, `justifyItems`, `justifyContent`, `placeItems`, `placeContent`) for precise control. The shorthands below set both the `-items` and `-content` variants to the same value, which is convenient but less flexible.

### `align`

Shorthand that sets both `align-items` and `align-content` to the same value.

```jsx
align = 'center';
align = 'flex-start';
align = 'space-between';
```

### `justify`

Shorthand that sets both `justify-items` and `justify-content` to the same value.

```jsx
justify = 'center';
justify = 'space-between';
justify = 'flex-end';
```

### `place`

Shorthand that sets both `place-items` and `place-content` to the same value.

```jsx
place = 'center';
place = 'stretch';
```

Individual props `placeContent` and `placeItems` are also available for separate control.

---

## Animation & Transition

### `transition`

Semantic transition names that expand to groups of CSS properties.

**Syntax:** `[name] [timing] [easing] [delay]` or `[name] [easing] [delay]` — comma-separated for multiple transitions.

When easing is provided without a duration, the default timing variable is used automatically.

**Semantic names:**

| Name                   | CSS properties                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `fill`                 | `background-color`, `background-image`, `--tasty-second-fill-color`                                                                         |
| `color`                | `color`                                                                                                                                     |
| `theme`                | `color`, `background-color`, `background-image`, `box-shadow`, `border`, `border-radius`, `outline`, `opacity`, `--tasty-second-fill-color` |
| `border`               | `border`, `border-top`, `border-right`, `border-bottom`, `border-left`                                                                      |
| `radius`               | `border-radius`                                                                                                                             |
| `shadow`               | `box-shadow`                                                                                                                                |
| `outline`              | `outline`, `outline-offset`                                                                                                                 |
| `preset`               | `font-size`, `line-height`, `letter-spacing`, `font-weight`, `font-style`                                                                   |
| `text`                 | `font-weight`, `text-decoration-color`                                                                                                      |
| `fade`                 | `mask`, `mask-composite`                                                                                                                    |
| `opacity`              | `opacity`                                                                                                                                   |
| `translate`            | `transform`, `translate`                                                                                                                    |
| `rotate`               | `transform`, `rotate`                                                                                                                       |
| `scale`                | `transform`, `scale`                                                                                                                        |
| `filter`               | `filter`, `backdrop-filter`                                                                                                                 |
| `image` / `background` | All background-related properties                                                                                                           |
| `width`                | `width`, `min-width`, `max-width`                                                                                                           |
| `height`               | `height`, `min-height`, `max-height`                                                                                                        |
| `gap`                  | `gap`, `margin`                                                                                                                             |
| `zIndex`               | `z-index` (same as writing `z-index`)                                                                                                       |
| `inset`                | `inset`, `top`, `right`, `bottom`, `left`                                                                                                   |

Any other name passes through as a CSS property. A name is never a `$name`: Tasty ignores a custom property there and warns. To transition a custom property, name it with `$$name` (`--name`) or `##name` (`--name-color`).

When two entries cover the same property, an entry that names that one property wins over a group such as `theme`, in either order: `opacity 120ms ease-in-out, theme` keeps the opacity timing. Otherwise the later entry wins, as in CSS.

Default timing: `$transition` (or `${name}-transition` with `$transition` fallback per semantic name). `$transition` is `80ms` until your tokens define it. Explicit zero can disable motion. For duration tokens and reduced motion, see [Motion](motion.md).

```jsx
transition = 'theme';
transition = 'fill, radius';
transition = 'fade $transition ease-in';
transition = 'fill ease-in'; // easing without duration (uses default timing)
transition = 'radius ease-in-out'; // easing keyword only
transition = '$$custom-prop'; // custom property transition
transition = 'none'; // no transition at all, e.g. under @media(prefers-reduced-motion: reduce)
```

`none` and the CSS-wide keywords (`inherit`, `initial`, `unset`, `revert`, `revert-layer`) are the whole value, not a name to transition.

**Recognized easing keywords:** `ease`, `ease-in`, `ease-out`, `ease-in-out`, `linear`, `step-start`, `step-end`. CSS easing functions (`cubic-bezier(...)`, `steps(...)`, `linear(...)`) are also recognized.

If the name is not a semantic name, it is used as a literal CSS property name.

---

### `animation`

`animation` is the native CSS shorthand. Tasty parses tokens in its value and
tracks local `@keyframes` names referenced by it, so it needs no custom style
handler. Define a complete animation with the shorthand, using a configured
duration token where appropriate (for example,
`animation: 'pulse $animation-duration ease-in infinite'`).

Use `animationDuration`, `animationTimeline`, `animationRange`, and other CSS
longhands when changing just one part of an existing animation in a state or
component extension. Setting `animation` resets omitted parts, including its
timeline and range. The same principle applies to `transitionDuration` and
other transition longhands when a base `transition` is already defined.
`transitionBehavior` remains a separate CSS longhand; Tasty's semantic
`transition` syntax covers name, timing, easing, and delay.

---

## Scrollbar & Overflow

### `scrollbar`

Scrollbar styling using CSS standard properties (`scrollbar-width`, `scrollbar-color`, `scrollbar-gutter`).

**Syntax:** `[width] [modifiers...] [thumb-color] [track-color]`

**Width values** (controls `scrollbar-width`, default is `thin`):

| Value  | Effect                                               |
| ------ | ---------------------------------------------------- |
| `thin` | Thin scrollbar (default)                             |
| `auto` | Browser-default scrollbar width                      |
| `none` | Hide scrollbar (still scrollable, no colors applied) |

**Modifiers** (controls gutter and overflow behavior):

| Modifier     | Effect                                                                     |
| ------------ | -------------------------------------------------------------------------- |
| `stable`     | Reserve space for scrollbar (`scrollbar-gutter: stable`)                   |
| `both-edges` | Reserve space on both sides (`scrollbar-gutter: stable both-edges`)        |
| `always`     | Force scrollbars visible (`overflow: scroll` + `scrollbar-gutter: stable`) |

**Overflow:** one handler writes the `overflow` property: the `overflow` handler, which reads `textOverflow` and `scrollbar`. Truncating `textOverflow` (`ellipsis`, `clip`, with or without lines) sets `hidden`; otherwise `overflow` applies as written; otherwise `always` sets `scroll`. `always` reserves the gutter only when the result is `scroll` or `auto`.

**Colors:** Up to 2 color values for thumb and track (optional), applied via `scrollbar-color`.

**Defaults:** When no colors are specified, the thumb color comes from `var(--scrollbar-thumb-color)` and the track color from `var(--scrollbar-track-color, transparent)`. These are not built-in — your design system should define `#scrollbar-thumb` and `#scrollbar-track` tokens (e.g. `'#text.5'` and `'#dark-bg'`). If neither token is defined, the track falls back to `transparent` via a CSS fallback, while the thumb has no CSS-level fallback — the browser treats the entire `scrollbar-color` declaration as invalid and reverts to the platform-default scrollbar appearance.

**Note:** `none` takes precedence over all other modifiers and colors. Combining `none` with other tokens (e.g., `"none always #red"`) produces a warning, and only `scrollbar-width: none` is applied.

| Value                            | Effect                                         |
| -------------------------------- | ---------------------------------------------- |
| `true`                           | Thin scrollbar with default thumb/track colors |
| `"none"`                         | Hidden scrollbar (still scrollable)            |
| `"thin #purple.40 #dark.04"`     | Thin scrollbar with custom colors              |
| `"auto #red #blue"`              | Browser-default width with custom colors       |
| `"always #primary.50 #white.02"` | Always visible with custom colors              |
| `"thin stable #red #blue"`       | Thin, gutter reserved, custom colors           |

### `fade`

Gradient-based edge fading using CSS masks. Use **comma-separated groups** to set different widths and colors per direction.

**Syntax:** `[width] [direction...] [#from-color] [#to-color]` — comma-separated for multiple groups

**Direction modifiers:** `top`, `right`, `bottom`, `left`

A group that names edges takes a **single** width, applied to every edge it names — different
widths per edge come from comma groups. A group that names no edge covers all four and keeps
plain CSS shorthand order, like `padding`. See the [`padding` rule](#padding).

| Value                       | Effect                                                                   |
| --------------------------- | ------------------------------------------------------------------------ |
| `"top"`                     | Fade top edge, default width `2x`, all other edges unfaded               |
| `"2x left right"`           | Fade left and right edges with `2x` width, top/bottom unfaded            |
| `"3x 1x"`                   | All edges faded — top/bottom `3x`, left/right `1x` (CSS shorthand order) |
| `"3x top, 1x bottom"`       | Fade top with `3x` width, bottom with `1x` width                         |
| `true`                      | All edges faded with the default width `2x`                              |
| `"2x #clear #dark"`         | All edges faded with `2x` width, from `#clear` to `#dark`                |
| `"top #a #b, bottom #c #d"` | Top fades from `#a` to `#b`, bottom fades from `#c` to `#d`              |

Colors are optional: first = transparent mask start, second = opaque mask end.

---

## Interaction

### `userSelect`

Emits `user-select` together with `-webkit-user-select`, so text selection
rules also work in Safari before 27.3, which reads only the prefixed property.
Every engine gets both declarations; the standard one comes last and wins.

Values pass through as authored: `none`, `auto`, `text`, `all`, `contain`, a
CSS-wide keyword, or a token (`$name`). Do not write `-webkit-user-select`
yourself.

```jsx
userSelect: { '': 'text', disabled: 'none' }
```

```css
-webkit-user-select: none;
user-select: none;
```

---

## Grid Aliases

### `gridColumns`

Alias for `grid-template-columns`.

| Value                                    | Effect                                 |
| ---------------------------------------- | -------------------------------------- |
| `"1fr 2fr 1fr"`                          | Three columns with ratios              |
| `3` (number)                             | Three equal `minmax(1px, 1fr)` columns |
| `"repeat(auto-fit, minmax(200px, 1fr))"` | Responsive columns                     |

### `gridRows`

Alias for `grid-template-rows`.

| Value             | Effect                  |
| ----------------- | ----------------------- |
| `"auto 1fr auto"` | Header, content, footer |
| `4` (number)      | Four equal `auto` rows  |

### `gridAreas`

Alias for `grid-template-areas`. Pass-through string value.

### `gridTemplate`

Alias for `grid-template`. Slash-separated rows/columns with number conversion.

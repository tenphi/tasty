# tasty/valid-value

Reports what Tasty cannot read in the value of a style: unknown words, extra values, colors where none belong, an empty string, a state with nothing to do, a quote, a parenthesis or a bracket without its pair, and comments.

**Presets:** error in recommended and strict. **Fix:** none.

## Why

Tasty warns about a value that it cannot read, but only during development, and only once that value renders. This rule runs the same code on every value it finds and reports the same words.

## Examples

```js
// ❌ padding="2x topp": this style doesn't know "topp". Its words are "top", "right", "bottom", "left".
padding: '2x topp'

// ❌ padding="1x / 2x": this style reads no slash. Write a space instead.
padding: '1x / 2x'

// ❌ "#dark #danger.5": only the first color is used here.
color: '#dark #danger.5'

// ❌ fill="url(/a.png)" is ignored: a background is one color. Write an image in the `image` style.
fill: 'url(/a.png)'

// ❌ Unknown function 'translte()'.
transform: 'translte(1x)'

// ❌ fill="surface": "surface" is no color. A color token has a "#": "#surface".
fill: 'surface'

// ❌ caretColor="##purple": "--purple-color" is the name of a property. For its value, write "#purple".
caretColor: '##purple'

// ❌ Modifier 'columns' is not valid for 'flow'.
flow: 'columns'

// ❌ 'svgFill' takes one paint, but 'url(#gradient) #purple #danger' has more than one value.
svgFill: 'url(#gradient) #purple #danger'

// ❌ 'margin' has an empty string, which is no value. Write a value, or false for none.
margin: ''

// ✅ Valid
fill: '#purple.5'
fill: '#surface+#dark.04'
fill: '(#brand, #surface.5)'
padding: '2x top bottom'
border: '1bw solid #red top'
border: '1bw Highlight' // CSS named and system colors are colors
width: 'min 200px'
display: '-webkit-box' // with -webkit-line-clamp; also -webkit-inline-box
position: '-webkit-sticky'
aspectRatio: '16/10' // <ratio> allows optional whitespace: same as '16 / 10'
svgFill: 'context-stroke'
svgFill: 'url(#gradient) #purple' // a fallback after a url()
```

## What is checked

- **Every style**, also `$name` and `#name`: what Tasty itself warns about, in text and in numbers. The rule knows the types that Tasty gives to its own properties, such as a time to `$transition`, not the ones of your `configure({ properties })`.
- **Styles that Tasty passes on to CSS**, such as `display`, `flow`, `opacity`, `zIndex` and `aspectRatio`: words and colors that they do not take.
- **Functions** in any value, except in the styles that hold names, such as `animation` and `gridArea`. A function works in any letter case.
- **CSS properties for a color**, such as `caretColor`: a word or a number that is no color, such as the `4%` in `'#dark 4%'`, and more colors than CSS takes, such as five in `borderColor`.
- **`svgFill` and `stroke`** are paints of SVG, so they also take `context-fill` and `context-stroke`. A `url()` can have one fallback, without a comma.
- **States with nothing to do.** `undefined` is reported in any state map. For the default state of a component without a base, [`tasty/require-default-state`](require-default-state.md) does it. `null`, which removes a state, and `'@inherit'`, which takes the value of the styles below, are reported in the styles of a component without a base: there are no styles below these. A map or styles with a spread or a `recipe` are left alone.

A prop in JSX with the name of a style can be another prop, such as `alt=""`. So an empty string, a number, `undefined`, `null` and the text of `content` are reported there only in an element that `tasty()` makes in the same file, or where the types say that the prop is a style, with [`typeAwareJSX`](../../README.md#type-aware-jsx-props).

The result of a function that your `tasty.config` lists in `functions` is unknown, so the rule does not check how the parts of such a value go together. A style that it lists in `styles` has a handler of your own, also when Tasty has a style of this name, so only the functions in its values are checked.

## Related rules

Each value is reported by one rule. These take a part of what Tasty says:

| Check | Rule |
| --- | --- |
| Values that name sides or corners | [`tasty/valid-directional-modifier`](valid-directional-modifier.md) |
| A `radius` of one unknown word | [`tasty/valid-radius-shape`](valid-radius-shape.md) |
| Two colors in `fill` | [`tasty/prefer-fill-mix`](prefer-fill-mix.md) |
| `preset`, `transition` and `recipe` | [`tasty/valid-preset`](valid-preset.md), [`tasty/valid-transition`](valid-transition.md), [`tasty/valid-recipe`](valid-recipe.md) |
| `!important` | [`tasty/no-important`](no-important.md) |

And these check that a name exists in your config:

| Check | Rule |
| --- | --- |
| Is `#purple` a known color token? | [`tasty/valid-color-token`](valid-color-token.md) |
| Is `3cols` a known unit? | [`tasty/valid-custom-unit`](valid-custom-unit.md) |
| Is `$spacign` a known custom property? | [`tasty/valid-custom-property`](valid-custom-property.md) |

## Options

None.

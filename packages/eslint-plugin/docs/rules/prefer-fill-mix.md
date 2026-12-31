# tasty/prefer-fill-mix

Reports a `fill` or `backgroundColor` of two or more colors, and replaces it with one color.

**Presets:** error in recommended and strict. **Fix:** autofix and editor suggestions.

**On Tasty 3**, state maps have other keys. Read [the page for Tasty 3](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/prefer-fill-mix.md) instead.

## Why

`fill` takes one color. Tasty ignores a value with two, so the element gets neither color, and warns about it only during development. The same is true of `backgroundColor`. Tasty 3 painted both: `'#surface #dark.04'` as a layer over the first color, and `'#dark 4%, #surface'` as a mix.

A compound color says the same as one color, in every color slot. `'#surface+#dark.04'` paints `#dark` at 4% over `#surface`: `color-mix(in srgb, var(--dark-color) 4%, var(--surface-color))`. Any other mix is `color-mix()` itself.

## Examples

```js
// ❌ fill="#surface #dark.04" is ignored: a background is one color. Write "#surface+#dark.04".
const Item = tasty({
  styles: {
    fill: {
      _: '#surface #clear',
      hovered: '#surface #dark.04',
      pressed: '#dark 8%, #surface',
    },
  },
});

// ✅ After the autofix
const Item = tasty({
  styles: {
    fill: {
      _: '#surface',
      hovered: '#surface+#dark.04',
      pressed: '#surface+#dark.08',
    },
  },
});
```

## Autofix

| Before | After |
| --- | --- |
| `'#base #tok.N'` | `'#base+#tok.N'` |
| `'#base #clear'`, `'#base #tok.0'` | `'#base'` |
| `'#tok N%, #base'`, `'#base, #tok N%'` | `'#base+#tok.N'` |
| `'#tok ($prop * 100%), #base'` | `'#base+#tok.$prop'` |
| `'#tok 0%, #base'` / `'#tok 100%, #base'` | `'#base'` / `'#tok'` |
| any other mix of two colors | `'color-mix(in srgb, <the same parts>)'` |

`#base` can be faded, or a compound itself: `'#accent 10%, #surface+#dark.04'` becomes `'#surface+#dark.04+#accent.1'`. A weight becomes the opacity the way Tasty reads it, as a decimal fraction: `4%` is `.04`, `4.5%` is `.045`, `30%` is `.3`. A base a compound cannot take, such as `rgb(…)`, is mixed in `color-mix()` itself.

**The fix keeps the color of Tasty 3.** A comma mix compiled to the same `color-mix()`. A layer had the same color when the overlay token holds an opaque color, also over a translucent base. If `#tok` itself holds a translucent color, the compound differs from the layer: give such a token an opaque color and put its alpha in the suffix.

Two mixes stay a `color-mix()` because a compound would change the color:

- `'#tok $weight, #base'` becomes `'color-mix(in srgb, #tok $weight, #base)'`. A compound's `$prop` opacity holds a number (`.04`), not a percentage (`4%`). To use one, change what the property holds and write `'#base+#tok.$alpha'`.
- A weighted `#clear` thins out the other color, while a compound leaves a transparent layer out.

## Reported without a fix

When the overlay's alpha is not written on it, the rule cannot tell what the layer was, so it only reports:

- an overlay token with no opacity, such as `'#surface #primary-accent-surface'`. If the token is opaque, it covered the base completely: use it alone. If it holds a translucent color, keep `fill: '#base'` and paint the token over it with `image: 'linear-gradient(#overlay, #overlay)'`, or split it into an opaque color and an opacity: `'#base+#overlay.$overlay-alpha'`.
- a literal overlay such as `rgb(0 0 0 / .1)`;
- three or more colors, or two around a slash;
- a comma value that is no mix of two colors, such as `'#surface, url(/a.png)'`.

The message is then the warning of Tasty. [`tasty/valid-value`](valid-value.md) reports an image in `fill`. A value with `!important` is checked once that is gone: [`tasty/no-important`](no-important.md) reports it.

## Translucent mix parts

A comma mix where no part has a percentage, and one is translucent, gets editor suggestions instead of an autofix, because it can mean two colors. In Tasty 3 `'#dark.04, #surface'` was 52% opaque: each part took half, and the alpha of `#dark.04` weighed it down once more. The rule suggests both:

- `'#surface+#dark.04'`, `#dark` at 4% over `#surface`, which was most likely meant. For `#clear` it is the other color alone.
- `'color-mix(in srgb, #dark.04, #surface)'`, the see-through color that Tasty 3 painted.

Opposite a part with a percentage, a faded part is the base the other is painted over, and the fix is exact: `'#dark 4%, #surface.5'` becomes `'#surface.5+#dark.04'`.

## Not checked

The rule reads values written in place, in styles that it can recognize and in the style props of a component. Search the code for the rest:

- two colors in a constant (`fill: HOVER_FILL`), in a state map held in a variable, in a joined string or in a template with `${…}`;
- a styles object that nothing marks as one: a constant without a type or a name such as `cardStyles`, an array of `Styles`, the object that a function or `useMemo<Styles>()` returns. `satisfies Styles` marks an object wherever it stands;
- a computed key (`['fill']`) and an object spread in place (`...{ fill: … }`).

## Options

None.

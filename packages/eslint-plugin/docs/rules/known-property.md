# tasty/known-property

Reports a style property name that is neither a Tasty style nor a CSS property, such as a typo.

**Presets:** warning in recommended and strict. **Fix:** none.

**On Tasty 3**, state maps have other keys. Read [the page for Tasty 3](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/known-property.md) instead.

## Why

Tasty passes an unknown key through as a CSS declaration, which the browser drops. A typo such as `colour` or `boarder` fails silently at runtime.

## Examples

```js
// ✅ Valid
tasty({ styles: { fill: '#purple', padding: '2x' } });

// ❌ Unknown style property 'colour'
tasty({ styles: { colour: '#purple' } });

// ❌ Unknown style property 'boarder'
tasty({ styles: { boarder: true } });

// ❌ 'hovered' is neither a style nor a sub-element
tasty({ styles: { hovered: { fill: '#purple' } } });

// ✅ A state goes into the value of each style
tasty({ styles: { fill: { _: '#white', hovered: '#purple' } } });
```

## A name with styles in it

In other CSS-in-JS libraries, a state is a key with styles in it. Tasty reads such a key as the name of a style, so `hovered: { fill: '#purple' }` styles nothing. The report says where a state goes. If the name is a sub-element, start it with a capital letter: `Title: { preset: 'h3' }`, not `title`.

## What counts as known

- **Tasty styles:** `display`, `font`, `preset`, `hide`, `whiteSpace`, `opacity`, `transition`, `gridArea`, `order`, `gridColumn`, `gridRow`, `placeSelf`, `alignSelf`, `justifySelf`, `zIndex`, `margin`, `inset`, `position`, `padding`, `overflow`, `scrollbar`, `textAlign`, `scrollMargin`, `scrollPadding`, `border`, `radius`, `shadow`, `outline`, `color`, `fill`, `svgFill`, `fade`, `image`, `textTransform`, `fontWeight`, `fontStyle`, `width`, `height`, `flexBasis`, `flexGrow`, `flexShrink`, `flex`, `flow`, `placeItems`, `placeContent`, `alignItems`, `alignContent`, `justifyItems`, `justifyContent`, `align`, `justify`, `gap`, `columnGap`, `rowGap`, `gridColumns`, `gridRows`, `gridTemplate`, `gridAreas`, `place`, `recipe`, `textOverflow`.
- **Enhanced logical styles**, one per axis and category:

  | Category | Block axis | Inline axis |
  | --- | --- | --- |
  | Size | `blockSize` (+ `minBlockSize`, `maxBlockSize`) | `inlineSize` (+ `minInlineSize`, `maxInlineSize`) |
  | Padding | `blockPadding` | `inlinePadding` |
  | Margin | `blockMargin` | `inlineMargin` |
  | Inset | `blockInset` | `inlineInset` |
  | Scroll margin | `blockScrollMargin` | `inlineScrollMargin` |
  | Scroll padding | `blockScrollPadding` | `inlineScrollPadding` |
  | Border | `blockBorder` | `inlineBorder` |

- **CSS properties.** The list is generated from `known-css-properties`, the MDN/W3C dataset that stylelint uses for `property-no-unknown`. It covers modern properties (`maskSize`, `anchorName`, `fieldSizing`, `viewTransitionName`, `textBox`) and SVG presentation and geometry properties. A small hand-kept supplement adds properties that ship before the dataset has them. At-rule descriptors that the specs (through `@webref/css`) do not also define as properties, such as `src`, `prefix`, `suffix`, `syntax`, `symbols` and `unicodeRange`, are left out: a style rule cannot declare them. Regenerate the list with `pnpm generate:css-properties`.
- **Names from your config:** the `styles` list in `tasty.config.*`, for handlers added through `configure({ handlers })`.

The native logical spellings (`paddingBlock`, `insetInlineStart`, `borderBlockColor`, …) are valid as CSS properties. They are not Tasty styles, so they get no defaults and no modifiers. [`tasty/prefer-shorthand-property`](prefer-shorthand-property.md) reports them with a migration.

## Keys this rule skips

- A key that starts with an uppercase letter is a sub-element ([`tasty/valid-sub-element`](valid-sub-element.md)).
- A key that starts with `@` is an at-rule key (`@keyframes`, `@property`, …) or a local state alias.
- A key that starts with `$` or `$$` defines a custom property (`$name` is `--name`).
- A key that starts with `#` or `##` defines a color token (`#name` is `--name-color`).
- A key that can only be a state, such as `':hover'`, `'theme=danger'` or `'hovered & pressed'`, is reported by [`tasty/valid-styles-structure`](valid-styles-structure.md).
- `--name` custom properties and vendor-prefixed properties (`-webkit-…`).
- A key that starts with `&` is a nested selector, which [`tasty/no-nested-selector`](no-nested-selector.md) reports.

## Options

None.

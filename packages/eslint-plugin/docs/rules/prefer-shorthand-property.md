# tasty/prefer-shorthand-property

Prefer Tasty's shorthand properties when defining a complete style, such as
`fill` instead of `backgroundColor`, and one style instead of a style and its side or limit.

**Presets:** warning in recommended and strict. **Fix:** autofix for pure key renames.

## Why

Tasty's shorthands carry its units, tokens, modifiers and defaults: `padding:
'1x, 2x top'` names its side, `radius: true` is the default radius, `blockPadding`
emits native logical CSS. A native longhand is plain CSS: it takes tokens and
units, and nothing else. Two names for one style also hide which one decides:
next to `fill`, `backgroundColor` wins.

## Examples

```js
// ❌ When defining the complete style, prefer tasty shorthand 'fill' instead of 'backgroundColor'.
tasty({ styles: { backgroundColor: '#purple' } });

// ✅ After the autofix
tasty({ styles: { fill: '#purple' } });

// ❌ 'padding' is in the same styles, so write 'paddingTop' as a part of it: padding: '..., ... top'.
tasty({ styles: { padding: '1x', paddingTop: '2x' } });

// ✅ One style
tasty({ styles: { padding: '1x, 2x top' } });

// ✅ One side alone sets nothing else
tasty({ styles: { paddingTop: '2x' } });
```

## Sides and limits

`paddingTop` sets one side, and `padding: '2x top'` sets the others to `0` too. In the same way, `maxWidth` sets one limit, and `width: 'max 20x'` sets `width` and `min-width` too. So a style for one side or one limit is right, and the rule leaves it alone, also in an extension.

It reports one only when the same object has the base style, such as `padding` or `width`, and both have one value for all states. Then one style gives the same CSS: `padding: '1x, 2x top'` or `width: 'initial 10x 20x'` (minimum, size, maximum). There is no fix, because an extension that sets `padding` replaces all of it then.

## Mapping

| Native CSS | Tasty |
| --- | --- |
| `backgroundColor` | `fill` |
| `backgroundImage` | `image` |
| `borderColor`, `borderWidth`, `borderStyle` | `border` |
| `borderTop`, `borderRight`, `borderBottom`, `borderLeft` | `border: '..., ... top'` and the other sides, next to `border` |
| `borderRadius` | `radius` |
| `minWidth`, `maxWidth` | `width: '{min} {size} {max}'`, next to `width` |
| `minHeight`, `maxHeight` | `height: '{min} {size} {max}'`, next to `height` |
| `flexDirection`, `flexWrap`, `flexFlow`, `gridAutoFlow` | `flow` |
| `flexGap` | `gap` |
| `rowGap`, `columnGap` | `gap: '{row} {column}'` |
| `gridTemplateColumns`, `gridTemplateRows`, `gridTemplateAreas` | `gridColumns`, `gridRows`, `gridAreas` |
| `top`, `right`, `bottom`, `left` | `inset: '..., ... top'` and the other sides, next to `inset` |
| `outlineColor`, `outlineWidth`, `outlineStyle` | `outline` |
| `outlineOffset` | `outline: '... / offset'` |
| `paddingTop`, `paddingRight`, `paddingBottom`, `paddingLeft` | `padding: '..., ... top'` and the other sides, next to `padding` |
| `marginTop`, `marginRight`, `marginBottom`, `marginLeft` | `margin: '..., ... top'` and the other sides, next to `margin` |
| `fontSize`, `letterSpacing`, `textTransform` | `preset` |
| `fontWeight`, `fontStyle` | `preset: 'name / strong'`, `'name / italic'` |
| `fontFamily` | `font` |
| `boxShadow` | `shadow` |
| `scrollbarWidth`, `scrollbarColor`, `scrollbarGutter` | `scrollbar` |
| `lineClamp` | `textOverflow: 'ellipsis / {lines}'` |

**Logical properties.** The enhanced behavior is on the `<axis><Category>`
names, and the native spellings are plain CSS:

| Native CSS | Tasty |
| --- | --- |
| `paddingBlock`, `paddingInline` | `blockPadding`, `inlinePadding` |
| `paddingBlockStart`, `paddingInlineEnd`, … | `blockPadding: '..., ... start'`, `inlinePadding: '..., ... end'`, …, next to the style of the axis |
| `marginBlock`, `marginInline` and their edges | `blockMargin`, `inlineMargin` |
| `insetBlock`, `insetInline` and their edges | `blockInset`, `inlineInset` |
| `scrollMarginBlock`, `scrollPaddingInline` and the like | `blockScrollMargin`, `inlineScrollPadding` and the like |
| `borderBlock`, `borderBlockColor`, `borderBlockWidth`, `borderBlockStyle` | `blockBorder` |
| `borderInlineStart`, … | `inlineBorder: '..., ... start'`, …, next to `inlineBorder` |
| `minBlockSize`, `maxBlockSize` | `blockSize: '{min} {size} {max}'`, next to `blockSize` |
| `minInlineSize`, `maxInlineSize` | `inlineSize: '{min} {size} {max}'`, next to `inlineSize` |

`lineHeight` is reported only in an extension layer: no preset reproduces an
arbitrary line height, and Tasty's preset handler reads `lineHeight` and lets it
override a preset's, so a complete style keeps it as written.

`columnGap` is not reported in a style object that also sets `columnCount`,
`columnWidth` or `columns`. A multi-column layout is a block, and on a block
Tasty's `gap` spaces the children with margins, so `columnGap` is the only way
to space the columns.

Logical corners (`borderStartStartRadius` and the like) are left out on purpose:
`radius` sets physical corners, so pointing a logical corner at it would be wrong.

## Autofix

Only renames that change nothing but the key are fixed, outside extension
layers: `backgroundColor` to `fill`, `borderRadius` to `radius`, and the logical
axis renames such as `paddingBlock: '1x 2x'` to `blockPadding: '1x 2x'`, which
emit the same `padding-block: 1x 2x`. When the object has the shorthand too,
or a spread that can have it, there is no fix, because it would write the same
key twice: keep one of them.
There is none for `backgroundColor` next to `background` either: both render
there, while `fill` gives way to `background`.

The others stay report-only, because the value changes too. A `border-*` rename
adds the style and color defaults that `border-block` never had (`border-block:
1bw` renders nothing).

## Extension layers

In an extension layer (`tasty(Base, {...})`, `variants`, `tastyStatic(Base,
{...})` or a `styles` prop), the report says the shorthand would replace the base's whole
property, and has no fix. Styles merge per key there, so renaming the key
replaces the base component's whole property instead of patching the part the
layer writes: `borderColor` to `border` resets the base's width and sides, and
`backgroundColor` to `fill` replaces a `fill` state map the layer never
mentioned.

The recommended shape is a token in the base component, set from the layer:

```js
// base component: the seam
const Card = tasty({ styles: { '#card-border': '#border', border: '#card-border' } });

// extension layer: no raw CSS longhand needed
const AccentCard = tasty(Card, { styles: { '#card-border': '#accent' } });
```

**Ownership.** That advice helps only if the base component is yours to edit,
so the report is skipped when the base is imported from a package. Over a UI kit
component, the only options left are the longhand already written or a rewrite
that would clobber the base. Components declared in the same file count as
owned, as do relative, absolute, `~`, `#` and `@/` imports. List a design system
published from the same monorepo in `ownedSources` in `tasty.config.ts`. A base
the plugin cannot resolve to an import is treated as owned.

```js
import { Button } from '@uikit/button';
import { Card } from './card';

// ✅ Not reported: '@uikit/button' is not this project's to change
tasty(Button, { styles: { borderColor: '#accent' } });

// ❌ Reported without a fix: the seam belongs in ./card
tasty(Card, { styles: { borderColor: '#accent' } });
```

## Changing one part with a token

A shorthand can also reset values you did not intend to change. In a component
extension, it replaces the base's whole definition, including its state map. The
rule reports these changes without an autofix.

For an independent override, expose the relevant part as a token in the original
component definition. Keep the other values and any states already defined there:

```tsx
const Card = tasty({
  styles: {
    '#card-border': '#border',
    border: '2bw #card-border',
  },
});

// Changes only the color
<Card tokens={{ '#card-border': '#danger' }} />;
```

Extension diagnostics point to the base component, where the token must be
exposed. Reports over imported components you cannot edit remain suppressed;
`ownedSources` can opt a design system from your own project back in.

For sub-elements, declare the token default on the component root and reference
it from the sub-element's shorthand. A default declared on the sub-element itself
would take precedence over a token inherited from the root.

`useStyles`, `useGlobalStyles`, and `tastyStatic` produce classes or CSS rather than
a component accepting `tokens`. Their diagnostics instead recommend setting the
corresponding CSS custom property on the target element, for example
`element.style.setProperty('--card-gap', '16px')`. These values must use CSS
units; the component `tokens` prop processes Tasty units such as `2x` for you.

Preset names and modifiers are static. For independent typography overrides,
use the CSS value tokens referenced by the original named preset, such as
`$body-font-size` for `preset: 'body'`. A token cannot replace the preset name
or its modifiers. Scrollbar width and gutter modifiers are also static;
independent token overrides belong in the `scrollbarWidth` or `scrollbarGutter`
longhand instead of the `scrollbar` DSL.

## Motion longhands

Motion longhands are left alone on purpose. Tasty has an enhanced `transition`
shorthand and accepts the native CSS `animation` shorthand. Replacing
`transitionDuration`, `animationDuration` or another motion longhand with a
shorthand could reset other values in a state or extension, and `animation` can
also reset `animationTimeline` and `animationRange`. Use a shorthand to define a
complete effect and longhands to change one part.
[`tasty/no-raw-transition-duration`](no-raw-transition-duration.md) and
[`tasty/no-raw-motion-duration`](no-raw-motion-duration.md) check raw timing in
either form.

## Options

None.

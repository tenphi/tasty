# Translate CSS into Tasty

Keep ordinary CSS properties in camelCase. Look for an equivalent [Tasty property](../styles.md) before adding longhands. This example assumes `#accent` is defined.

```tsx
import { tasty } from '@tastyle/react';

const Ticket = tasty({
  as: 'button',
  styles: {
    width: '0 (100% - 2x) 40x',
    inlinePadding: '2x',
    blockPadding: '1x',
    radius: '1r',
    border: '#accent',
    fill: { _: '#clear', ':hover': '#accent.12' },
    outline: { _: 'none', ':focus-visible': '1ow #accent / .5x' },
  },
});
```

- [Width](../styles.md#width) accepts min, preferred, max. Two lengths mean min and max with auto preferred. Parentheses perform math. With stock units in a 300px parent expect 284px, capped at 320px.
- `x` is spacing, `r` radius, `cr` card radius, `bw` border width, `ow` outline width. Check project units. Setting `$gap` alone leaves `x` unchanged.
- Prefer logical sides for writing direction. Use `inlinePadding: '2x start'` for one edge. For distinct physical edges use `padding: '1x top, 2x right'`.
- `border: '#accent'` uses the default width. The outline uses one outline width and a half-step offset. Check keyboard focus while hovering.
- `#accent.12` means 12% opacity, `.5` means 50%, `.05` means 5%.
- `'#surface+#dark.04'` paints 4% of `#dark` over `#surface`, in any style that takes a color. Join only tokens, and only solid ones after the first. `#dark.$alpha` needs a number such as `.04`. For an `rgb()` base, a percentage or another space, write `color-mix(in srgb, #dark 4%, #surface)`. [Mix colors](../dsl.md#compound-colors)
- `fill` takes one color. Two colors with a space or a comma paint nothing. A gradient, another image or a translucent token over the fill goes in `image`: `'linear-gradient(#overlay, #overlay)'`.

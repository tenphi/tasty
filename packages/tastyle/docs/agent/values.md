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
- `fill` takes one color. `'#surface+#dark.04'` paints 4% of `#dark` over `#surface`. Two colors with a space or a comma paint nothing. Write a gradient or another image in `image`. [Mix colors](../dsl.md#compound-colors)

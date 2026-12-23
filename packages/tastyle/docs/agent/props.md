# Choose a component API

Start with the call site. Preserve required props, semantics and the base component’s override contract.

```tsx
import { tasty } from '@tastyle/react';

const Tag = tasty({
  as: 'span',
  modProps: { density: ['compact', 'regular'] as const },
  tokenProps: { tint: '#tag' },
  styleProps: ['margin'],
  styles: {
    '#tag': '#current',
    padding: { '': '1x 2x', 'density=compact': '.5x 1x' },
    radius: '1r',
  },
  variants: {
    default: { fill: '#tag.12' },
    outline: { border: '#tag' },
  },
});

<Tag density="compact" tint="#accent" variant="outline" margin="1x">
  Paid
</Tag>;
```

- `modProps` exposes a typed state. Use `mods` internally for flags. Neither implements behavior.
- `tokenProps` takes a runtime value. Here `tint` overrides `--tag-color` with the project’s `#accent`. Omit it for `#current`. Pass an object with `tokens` when no direct prop is needed. [Dynamic values](tokens.md)
- `styleProps` opts into individual layout overrides.
- `variants` selects a named bundle. Omitting `variant` here selects `default`. A named variant inherits the base styles, so put shared styles in `styles`.

Verify the compact padding and border. Inspect `data-density="compact"` and the custom property. Check that `tint` and `density` did not leak as native attributes. Type-check callers.

To extend a component that forwards `styles` use `tasty(Base, options)`. For a third-party component that forwards `className`, use `as: Base` and check it forwards `style` for tokens. [Wrapping](../react-api.md#style-a-third-party-component-or-a-tag)

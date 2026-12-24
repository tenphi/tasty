# Adapt to available space

Choose the input. Use `@media(w >= 640px)` for the viewport. For a reusable component inside a sidebar or grid, query an ancestor’s width.

```tsx
import { tasty } from '@tastyle/react';

const Shelf = tasty({
  styles: { containerType: 'inline-size', containerName: 'cart' },
});

const Summary = tasty({
  styles: {
    '@wideCart': '@(cart, w >= 640px)',
    display: 'flex',
    flow: { _: 'column', '@wideCart': 'row' },
    gap: { _: '1x', '@wideCart': '2x' },
  },
});
```

```tsx
<Shelf>
  <Summary>
    <span>Two scoops</span>
    <span>€6</span>
  </Summary>
</Shelf>
```

- `Summary` must be **inside** the container. `@(w >= 640px)` uses the nearest eligible ancestor. A name skips nearer containers with other names.
- Keep an alias in `styles` for local reuse. Check [shared aliases](system.md#runtime) before adding one. A query needs a literal length or a unit that resolves to one. CSS variables cannot set breakpoints.
- If the component can render without a container, both a query and its negation can fail. Use the [fallback floor](enhance.md) `__` for values that must survive this case.

Hold the viewport fixed. Resize the container’s content box from 639px to 640px. Expect column → row and gap 1x → 2x. Then change viewport width while holding the container fixed. The layout should stay put. [Container queries](../dsl.md#--container-queries)

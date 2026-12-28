# Combine states and keep priorities

Write one flat map per property. Use `&` for AND, `|` or comma for OR, `!` for NOT and `^` for exactly one of two. AND binds more tightly than OR, as in JavaScript: `a | b & c` is `a | (b & c)`. For the other order, write `(a | b) & c`.

```tsx
import { tasty } from '@tastyle/react';

const Action = tasty({
  as: 'button',
  styles: {
    '@engaged': ':hover | :focus-visible',
    fill: {
      _: '#clear',
      '@engaged & !pending': '#current.08',
      disabled: '#current.04',
    },
  },
});

const OrderAction = tasty(Action, {
  styles: {
    fill: {
      'pending & (:hover | :focus-visible)': '#current.12',
      disabled: '@inherit',
    },
  },
});
```

`pending` reads `data-pending` from `mods`. Supply actual disabled semantics separately with the button’s `disabled` prop.

A new key appends. Here `disabled: '@inherit'` moves the original disabled value after the new branch. Without that line, hovering a disabled pending button could override its disabled fill. [Change an existing branch](override.md) in place when its priority is already right.

## Verify the overlap

Render `<OrderAction mods={{ pending: true }}>Save</OrderAction>`. Verify `#clear` at rest, `#current.12` on hover or keyboard focus and `#current.04` when disabled. Clear pending and check `#current.08` on hover. These fractions mix the current text color, which can itself be translucent.

For intentional removals, `null` discards an inherited value or state, and a recipe can supply it. `false` means no value: no CSS, also with a recipe. `undefined` changes nothing. [All values](../dsl.md#resetting-properties-with-null-and-false)

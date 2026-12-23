# Connect a behavior to styles

Inspect the rendered control. Use its existing behavior library. Let the behavior handle keyboard input and selection. Style the states it exposes.

- Native button → `:hover`, `:active`, `:focus-visible`. Native `disabled` also sets `data-disabled` on Tasty components.
- App state → `mods={{ pending: true }}` sets `data-pending`. Use `pending`. Keep native and ARIA semantics on the control.
- Toggle → style persistent `selected` separately from transient `pressed`. Pick one client example. Both assume the project defines `#accent`.

## UniAria

Spread the full root props onto the button, including its ref and handlers.

```tsx
import { tasty } from '@tastyle/react';
import { useToggleButton } from '@uniaria/react/toggle-button';

const Pin = tasty({
  as: 'button',
  styles: { fill: { '': '#clear', selected: '#accent.12' } },
});

export function PinOrder() {
  const { parts } = useToggleButton();
  return <Pin {...parts.root}>Pin order</Pin>;
}
```

## React Aria Components

Wrap the behavior with `as`. It supplies the state attributes.

```tsx
import { tasty } from '@tastyle/react';
import { ToggleButton } from 'react-aria-components';

export const Pin = tasty({
  as: ToggleButton,
  styles: { fill: { '': '#clear', selected: '#accent.12' } },
});
```

Render `<PinOrder />` or `<Pin>Pin order</Pin>`. Tab to it, press Space, then release. Verify visible focus, `aria-pressed="true"`, `data-selected` and the tint. A second press clears selection. [State sources](../interactive-states.md#1-where-a-state-comes-from)

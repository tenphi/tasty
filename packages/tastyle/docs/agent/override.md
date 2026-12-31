# Change one inherited state

Use when one consumer needs a different value. If every instance should change, edit the original branch in place.

## Preserve priority

Read the base property and the attributes its behavior supplies. Check that the requested key already exists. This example assumes the project defines the colors and the field exposes these modifiers.

```tsx
import { tasty } from '@tastyle/react';

const Field = tasty({
  styles: {
    fill: {
      _: '#field',
      hovered: '#ink.08',
      'focus-within': '#focus',
      invalid: '#danger',
      disabled: '#panel',
    },
  },
});
```

For a blue hover tint on orders only, check `pnpm exec tastyle config tokens '#blue'` or `harnesspm run tasty:config tokens '#blue'`. Change only the existing branch.

```tsx
const OrderField = tasty(Field, {
  styles: { fill: { hovered: '#blue.12' } },
});
```

The existing key keeps its position. Adding the default state `_` would replace the whole inherited map, dropping focus, invalid and disabled. To change only the default, name each state you keep: `{ _: '#sky', hovered: '@inherit', 'focus-within': '@inherit', … }`. Don't use `__` for this. The inherited `_` covers it. A **new** key appends and can outrank them. Decide its priority before adding it. [Reordering and removal](logic.md)

## Verify the merged result

With hover active, add one state at a time. For example, render `<OrderField mods={{ hovered: true, invalid: true }} />`.

| Additional state | Order fill |
| --- | --- |
| None | `#blue.12` |
| Focus within | `#focus` |
| Invalid | `#danger` |
| Disabled | `#panel` |

The base hover must remain `#ink.08`. Check the rendered component or give [the CSS tool](check.md) the **complete merged map**. The child fragment alone has no parent context.

To change one side or limit of the base, use its own style: `paddingTop: '2x'`, `maxWidth: '40x'`. `padding: '2x top'` resets the other sides. [Padding](../styles.md#padding)

# Compose a component

Use a semantic root. Expose direct props sparingly, e.g. `styleProps: ['gap']` on a layout primitive. A label following the root can be a sub-element. Make a button with independent states its own component.

```tsx
import { tasty } from '@tastyle/react';

const Order = tasty({
  as: 'article',
  elements: { Group: 'div', Total: 'span' },
  styles: {
    Group: { display: 'flex', gap: '1x' },
    Total: { opacity: { '': '1', pending: '.6' } },
  },
});

const Edit = tasty({
  as: 'button',
  styles: {
    inlineMargin: { '': '0', '@parent(Group, >)': 'auto start' },
  },
});
```

```tsx
<Order mods={{ pending: true }}>
  <Order.Group>
    <Order.Total>€12</Order.Total>
    <Edit type="button">Edit</Edit>
  </Order.Group>
</Order>
```

- `Order.Total` renders `data-element="Total"`. Its `pending` reads the article. Use `@own(:hover)` inside `Total` for the span itself.
- `@parent(Group, >)` checks the direct DOM parent for `data-element="Group"`. Remove `, >` for any ancestor. A wrapper changes the match.
- To allow overrides, forward `styles` to the root and `editStyles` to `Edit` as `styles`. A portal outside the root needs its own component. Forward local `tokens` and relevant `mods` explicitly. [Portal example](../component-parts.md#3-portals)

Verify only the total dims. The button moves to inline end only as a direct child of the group. Test both text directions. [Wire interactions](states.md)

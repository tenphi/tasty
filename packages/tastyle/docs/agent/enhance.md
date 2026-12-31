# Add a CSS feature with a fallback

Keep the control usable when the browser ignores the feature. Test support for a property with `@supports(display: grid)` or for a selector with `@supports($, :has(*))`.

```tsx
import { tasty } from '@tastyle/react';

const Option = tasty({
  as: 'label',
  styles: {
    display: 'flex',
    gap: '1x',
    border: {
      _: '#current',
      '@supports($, :has(*)) & :has(:checked)': '#accent',
    },
  },
});
```

```tsx
<Option>
  <input type="checkbox" /> Gift wrap
</Option>
```

Use a project-defined `#accent`. The native checkbox carries selection. The label border adds feedback. `:has(:checked)` tests the descendant. A `checked` modifier on the label would read the wrong element.

## Choose the base value

- `_` is the default state, the right key here too. `@supports` is true or false in every browser, so the base border stays where `:has()` is unknown.
- `__` is the fallback floor, a value under all states. Use it only where a query or a selector can be unknown: a container query without a container, `scroll-state(...)`, a media feature that some browsers don't have, such as `prefers-reduced-transparency`, or a selector with no `@supports` before it. Then neither the state nor `_` applies. Example: `padding: { __: '2x', '@(scroll-state(stuck: top))': '1x' }`. [Fallback floor](../dsl.md#__--fallback-floor)

Inspect the CSS for a base border under `@supports (not …)`. Toggle the checkbox by keyboard. Expect the accent only while checked in a supporting browser. To test the fallback, change `:has(*)` to `:nope(*)`. The base border and native checked state must remain. [Feature queries](../dsl.md#supports--feature-queries)

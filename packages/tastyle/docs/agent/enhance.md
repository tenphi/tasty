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
      __: '#current',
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

- `''` is the Tasty 3 default. It applies when higher states fail. A browser can discard an unknown selector even inside a negation.
- `_` is the always-on fallback. Here the base border must survive even if the entire conditional rule is discarded. Write `_` alone as a key, first. If you also need a distinct default, put `''` second. [Fallback rules](../dsl.md#_--fallback-floor)

Inspect the CSS for an unconditional border. Toggle the checkbox by keyboard. Expect the accent only while checked in a supporting browser. Disable the enhancement rule and verify the base border and native checked state remain. [Feature queries](../dsl.md#supports--feature-queries)

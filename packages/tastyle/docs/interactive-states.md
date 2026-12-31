# Interactive States

A mouse, a keyboard and a behavior library can all make a button look pressed. Inspect the attribute or pseudo-class that actually changes before writing its style.

## 1. Where a state comes from

A state key in a state map matches an attribute or a pseudo-class on the element:

| The state comes from                                                                 | Key                                               | Matches                                              |
| ------------------------------------------------------------------------------------ | ------------------------------------------------- | ---------------------------------------------------- |
| The browser                                                                          | `:hover`, `:focus-visible`, `:active`, `:checked` | The pseudo-class                                     |
| React Aria, on its components                                                        | `hovered`, `pressed`, `focus-visible`, `selected` | `[data-hovered]`, `[data-pressed]`, …                |
| Your component, through `mods={{ open, size }}` or `modProps`                        | `open`, `size=small`                              | `[data-open]`, `[data-size="small"]`                 |
| The `disabled`, `checked` or `hidden` prop (or `isDisabled`, …) of a Tasty component | `disabled`, `checked`, `hidden`                   | `[data-disabled]`, `[data-checked]`, `[data-hidden]` |

On a React Aria component, use React Aria's states, not the pseudo-classes. Its `hovered` ignores the hover a touch screen emulates, and `pressed` follows the keyboard and touch too. To disable one, pass `isDisabled`: Tasty passes it on to the component and sets `data-disabled` as well. What each component sets is in its own docs:

| React Aria component      | States                                                                   |
| ------------------------- | ------------------------------------------------------------------------ |
| `Button`                  | `hovered`, `pressed`, `focused`, `focus-visible`, `disabled`, `pending`  |
| `Group`                   | `hovered`, `focus-within`, `focus-visible`, `disabled`, `invalid`        |
| `Input`                   | `hovered`, `focused`, `focus-visible`, `disabled`, `invalid`             |
| `ComboBox`, `Select`      | `open`, `focused`, `disabled`, `invalid`, `required`                     |
| `ListBoxItem`, `MenuItem` | `hovered`, `pressed`, `focused`, `focus-visible`, `selected`, `disabled` |
| `Popover`                 | `entering`, `exiting`, `placement=bottom` (`top`, `left`, `right`)       |

## 2. Order states by priority

The last key that matches wins, and Tasty turns the earlier keys off, so no two values ever compete. Write the states from the least to the most important: the default state `_`, hover, press, focus, invalid, disabled.

```tsx
import { Button as AriaButton } from 'react-aria-components';
import { tasty } from '@tastyle/react';

const Button = tasty({
  as: AriaButton,
  styles: {
    fill: {
      _: '#accent',
      hovered: '#accent-hover',
      pressed: '#accent-pressed',
      disabled: '#disabled',
    },
    outline: { _: '#clear', 'focus-visible': '1ow #focus / 1bw' },
    transition: 'fill, outline',
  },
});
```

A disabled button that is hovered gets `#disabled`: `disabled` comes last. Join states when a value needs both: `'invalid & focused'`. [State keys](dsl.md#state-key-types)

## 3. Whose state

- **The root's.** Inside a sub-element, a key reads the root's state: `Label: { color: { _: '#text', disabled: '#text.5' } }` dims the label when the root is disabled.
- **The sub-element's own.** `@own(…)` reads the sub-element's state: `Icon: { color: { _: '#text', '@own(hovered)': '#accent' } }`. [`@own()`](dsl.md#own--sub-elements-own-state)
- **An ancestor's.** `@parent(hovered)` reads any ancestor, `@parent(hovered, >)` the direct parent. [`@parent()`](dsl.md#parent--parent-element-states)
- **Another component's.** A part that is its own component, or one in a portal, doesn't see the root's states. Pass them to it as `mods`. [Components with parts](component-parts.md)

## 4. Sizes and other variants

A size is a value modifier. Declare it with `modProps`, and give each property a key per size:

```tsx
const Field = tasty({
  modProps: { size: ['small', 'medium'] as const },
  styles: {
    height: { _: '5x', 'size=small': '4x' },
    padding: { _: '0 1.5x', 'size=small': '0 1x' },
    preset: { _: 't2', 'size=small': 't3' },
  },
});

<Field size="small" />; // renders data-size="small"
```

`modProps` turns the props into modifiers; `mods` takes any. [Mod props](react-api.md#mod-props). For whole style sets that a prop picks, see [Variants](react-api.md#variants).

## 5. Check it

`tastyle styles '<json>'`, from the package [`tastyle`](getting-started.md#install), prints the CSS a styles object makes, with the selector of each state. With Tasty's harness, an agent runs it as `tasty:styles`:

```sh
npx tastyle styles '{"fill":{"_":"#accent","hovered":"#accent-hover","disabled":"#disabled"}}'
```

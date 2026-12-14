# Components with Parts

How to style a component made of several parts, such as a combo box, a select or a text field, so that each part looks right and a user can restyle each one. Read [Tasty Style Rules for AI Agents](ai-agents.md) first.

## 1. Decide what each part is

| The part                                                                  | Make it                                                                              |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Follows the root's states, with a few styles: a label, an icon, a hint    | A sub-element: a capitalized key in the root's `styles`                              |
| Has its own states and many styles: an input box, a button, a list option | Its own `tasty()` component, with a `<part>Styles` prop on the root component        |
| Renders in a portal: a popover, a menu, a tooltip                         | Its own `tasty()` component, with a `<part>Styles` prop, and the root's `tokens` too |

All sub-elements of a component share one style chunk, so restyling one sub-element emits the rules of all of them again. A part that is its own component is restyled on its own. [Sub-element or its own component](methodology.md#sub-element-or-its-own-component) explains why.

## 2. An example: a combo box

```tsx
import {
  Button as AriaButton,
  ComboBox as AriaComboBox,
  Group,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Popover as AriaPopover,
} from 'react-aria-components';
import type { ComboBoxProps as AriaComboBoxProps } from 'react-aria-components';
import { tasty } from '@tenphi/tasty';
import type { Styles, Tokens } from '@tenphi/tasty';

interface Item {
  id: string;
  name: string;
}

// The root, with the parts that only follow its states.
const ComboBoxElement = tasty({
  as: AriaComboBox<Item>,
  styles: {
    display: 'grid',
    gap: '.5x',
    Label: { preset: 't3', color: { '': '#text', disabled: '#text.5' } },
  },
});

// The input box has its own hover state, so it is a component.
const FieldBox = tasty({
  as: Group,
  styles: {
    display: 'flex',
    radius: '1r',
    fill: '#surface',
    border: {
      '': '1bw #border',
      hovered: '1bw #border-strong',
      'focus-within': '1bw #accent',
    },
    Input: { flexGrow: 1, padding: '1x 1.5x', fill: '#clear', border: 'none' },
  },
});

const Trigger = tasty({
  as: AriaButton,
  styles: {
    padding: '0 1x',
    fill: { '': '#clear', pressed: '#surface-pressed' },
  },
});

// The popover renders in a portal, outside the root.
const Popover = tasty({
  as: AriaPopover,
  styles: {
    padding: '.5x',
    radius: '1cr',
    fill: '#surface',
    shadow: '0 1x 3x #shadow',
  },
});

const Option = tasty({
  as: ListBoxItem<Item>,
  styles: {
    padding: '1x 1.5x',
    radius: '1r',
    fill: { '': '#clear', focused: '#surface-hover', selected: '#accent.1' },
  },
});

// Tasty owns `className` and `style` on its components.
interface ComboBoxProps extends Omit<
  AriaComboBoxProps<Item>,
  'children' | 'className' | 'style'
> {
  label: string;
  styles?: Styles;
  fieldStyles?: Styles;
  popoverStyles?: Styles;
  optionStyles?: Styles;
  tokens?: Tokens;
}

export function ComboBox({
  label,
  styles,
  fieldStyles,
  popoverStyles,
  optionStyles,
  tokens,
  ...props
}: ComboBoxProps) {
  return (
    <ComboBoxElement {...props} styles={styles} tokens={tokens}>
      <Label data-element="Label">{label}</Label>
      <FieldBox styles={fieldStyles}>
        <Input data-element="Input" />
        <Trigger>▾</Trigger>
      </FieldBox>
      <Popover styles={popoverStyles} tokens={tokens}>
        <ListBox<Item>>
          {(item) => <Option styles={optionStyles}>{item.name}</Option>}
        </ListBox>
      </Popover>
    </ComboBoxElement>
  );
}
```

- **Sub-elements** get their key from `data-element`. Use `elements` to have Tasty render them (`<Card.Title>`), or set `data-element` on a part another library renders, as here. [Sub-element styling](react-api.md#sub-element-styling)
- **A generic component**, such as React Aria's `ComboBox`, loses its type parameter in `as`. Give it one: `as: AriaComboBox<Item>`.
- **React Aria** sets `data-hovered`, `data-pressed`, `data-focused`, `data-selected`, `data-disabled` and more on its components, and Tasty's state keys `hovered`, `pressed`, `focused` read them. [Interactive states](interactive-states.md)
- **Each part that is a component** gets its own `<part>Styles` prop, passed to it as `styles`. `tasty/no-styles-prop` allows that from `@tenphi/eslint-plugin-tasty` 1.23.
- **A part that is a component no longer sees the root's states.** Pass it the ones it needs as `mods`, such as `mods={{ size }}`.

## 3. Portals

The popover renders at the end of `<body>`, so nothing from the root reaches it: not a sub-element selector, not `@parent()`, and not the custom properties of the root's `tokens` prop. Make it its own component, and pass it the same `tokens` and the `mods` its styles read.

## 4. Restyling it

`tasty(Component, …)` merges `styles` and every option whose name ends in `Styles` with what an instance passes:

```tsx
const BrandComboBox = tasty(ComboBox, {
  fieldStyles: { radius: 'round', border: { hovered: '1bw #brand' } },
  tokens: { '#accent': '#brand' },
});
```

- A state map without `''` merges into the part's states, so this changes only the hover border. [Extending](dsl.md#extending-vs-replacing-state-maps)
- Only the chunks a part's styles change are emitted again, under a new class.
- A token is a custom property on the element, so `tokens` changes this instance and its popover only.

# Components with Parts

How to style a component made of several parts, such as a menu, a date picker or a form field, so that each part looks right and a user can restyle each one. Read [Tasty Style Rules for AI Agents](ai-agents.md) first.

## 1. Decide what each part is

| The part                                                                  | Make it                                                                              |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Follows the root's states, with a few styles: a label, an icon, a hint    | A sub-element: a capitalized key in the root's `styles`                              |
| Has its own states and many styles: an input box, a button, a list option | Its own `tasty()` component, with a `<part>Styles` prop on the root component        |
| Renders in a portal: a popover, a menu, a tooltip                         | Its own `tasty()` component, with a `<part>Styles` prop, and the root's `tokens` too |

All sub-elements of a component share one style chunk, so restyling one sub-element emits the rules of all of them again. A part that is its own component is restyled on its own. [Sub-element or its own component](methodology.md#sub-element-or-its-own-component) explains why.

## 2. An example: a menu button

```tsx
import {
  Button as AriaButton,
  Keyboard,
  Menu,
  MenuItem as AriaMenuItem,
  MenuTrigger,
  Popover as AriaPopover,
  Text,
} from 'react-aria-components';
import type { MenuProps, MenuTriggerProps } from 'react-aria-components';
import { tasty } from '@tenphi/tasty';
import type { Styles, Tokens } from '@tenphi/tasty';

interface Action {
  id: string;
  name: string;
  shortcut?: string;
}

// The root is the trigger, with a part that only follows its states.
const Trigger = tasty({
  as: AriaButton,
  styles: {
    display: 'inline-flex',
    gap: '1x',
    padding: '1x 1.5x',
    radius: '1r',
    fill: {
      '': '#surface',
      hovered: '#surface-hover',
      pressed: '#surface-pressed',
    },
    Icon: { color: { '': '#text-soft', hovered: '#text' } },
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

// An item has its own states, so it is a component.
// Its label and shortcut follow the item's states: they are its sub-elements.
const Item = tasty({
  as: AriaMenuItem<Action>,
  styles: {
    display: 'flex',
    gap: '2x',
    padding: '1x 1.5x',
    radius: '1r',
    fill: {
      '': '#clear',
      focused: '#surface-hover',
      pressed: '#surface-pressed',
    },
    Label: { flexGrow: 1 },
    Shortcut: { color: { '': '#text-soft', focused: '#text' } },
  },
});

interface ActionMenuProps extends Omit<MenuTriggerProps, 'children'> {
  label: string;
  items: Action[];
  onAction?: MenuProps<Action>['onAction'];
  styles?: Styles;
  popoverStyles?: Styles;
  itemStyles?: Styles;
  tokens?: Tokens;
}

export function ActionMenu({
  label,
  items,
  onAction,
  styles,
  popoverStyles,
  itemStyles,
  tokens,
  ...props
}: ActionMenuProps) {
  return (
    <MenuTrigger {...props}>
      <Trigger styles={styles} tokens={tokens}>
        {label}
        <span data-element="Icon" aria-hidden="true">
          ▾
        </span>
      </Trigger>
      <Popover styles={popoverStyles} tokens={tokens}>
        <Menu<Action> items={items} onAction={onAction}>
          {(item) => (
            <Item styles={itemStyles} textValue={item.name}>
              <Text slot="label" data-element="Label">
                {item.name}
              </Text>
              {item.shortcut && (
                <Keyboard data-element="Shortcut">{item.shortcut}</Keyboard>
              )}
            </Item>
          )}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
```

- **Sub-elements** get their key from `data-element`. Use `elements` to have Tasty render them (`<Card.Title>`), or set `data-element` on a part another library renders, as here. [Sub-element styling](react-api.md#sub-element-styling)
- **A sub-element follows the component it belongs to.** The shortcut reads the item's `focused`, not the trigger's states.
- **A generic component**, such as React Aria's `MenuItem`, loses its type parameter in `as`. Give it one: `as: AriaMenuItem<Action>`.
- **React Aria** sets `data-hovered`, `data-pressed`, `data-focused`, `data-selected`, `data-disabled` and more on its components, and Tasty's state keys `hovered`, `pressed`, `focused` read them. [Interactive states](interactive-states.md)
- **Each part that is a component** gets its own `<part>Styles` prop, passed to it as `styles`. `tasty/no-styles-prop` allows that from `@tenphi/eslint-plugin-tasty` 1.23.
- **Tasty owns `className` and `style`** on its components. When the root's props extend a React Aria component's, leave those two out (`Omit<…, 'className' | 'style'>`). `MenuTrigger` renders no element of its own, so it has neither.
- **A part that is a component no longer sees the root's states.** Pass it the ones it needs as `mods`, such as `mods={{ size }}`.

## 3. Portals

The popover renders at the end of `<body>`, so nothing from the root reaches it: not a sub-element selector, not `@parent()`, and not the custom properties of the root's `tokens` prop. Make it its own component, and pass it the same `tokens` and the `mods` its styles read.

## 4. Restyling it

`tasty(Component, …)` merges `styles` and every option whose name ends in `Styles` with what an instance passes:

```tsx
const DangerMenu = tasty(ActionMenu, {
  itemStyles: { fill: { pressed: '#danger.2' } },
  tokens: { '#surface-hover': '#danger.1' },
});
```

- A state map without `''` merges into the part's states, so `itemStyles` changes only a pressed item's fill. [Extending](dsl.md#extending-vs-replacing-state-maps)
- Only the chunks a part's styles change are emitted again, under a new class.
- A token is a custom property on the element, so `tokens` changes this instance and its popover only: the hovered trigger and the focused item.

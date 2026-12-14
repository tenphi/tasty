---
'@tenphi/tasty': minor
---

`isDisabled`, `isHidden`, and `isChecked` now reach a component `as` under their own names, so `tasty({ as: AriaComboBox })` with `isDisabled` disables the React Aria component instead of only looking disabled. Tasty still sets `data-disabled`, `data-hidden`, and `data-checked`, and a DOM tag still gets `disabled`, `hidden`, and `checked`. An `is*` prop left `undefined`, as a wrapper forwards an optional prop, no longer overrides a `disabled`, `hidden`, or `checked` passed with it.

**Behavior change:** a component `as` that relied on Tasty turning `isDisabled` into `disabled` (or `isHidden` into `hidden`, `isChecked` into `checked`) now gets the `is*` prop instead. Pass `disabled` to it directly, or read `isDisabled` in the component.

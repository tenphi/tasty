---
'@tenphi/tasty': minor
---

`isDisabled`, `isHidden`, and `isChecked` now also reach a component `as` under their own names, so `tasty({ as: AriaComboBox })` with `isDisabled` disables the React Aria component instead of only looking disabled. The component still gets `disabled`, `hidden`, and `checked` as before, so one that reads them keeps working, and Tasty still sets `data-disabled`, `data-hidden`, and `data-checked`. A DOM tag gets only the HTML attributes, as before. An `is*` prop left `undefined`, as a wrapper forwards an optional prop, no longer overrides a `disabled`, `hidden`, or `checked` passed with it.

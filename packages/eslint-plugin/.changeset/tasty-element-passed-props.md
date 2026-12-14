---
'@tenphi/eslint-plugin-tasty': patch
---

Value rules no longer check a prop that a `tasty({ ... })` element passes on to its DOM element or third-party `as` component, such as React Aria's `maxHeight={280}` on `tasty({ as: Popover })`: such an element takes only its `styleProps`, Tasty's base style props and the new `baseStyleProps` list of `tasty.config.*` as styles.

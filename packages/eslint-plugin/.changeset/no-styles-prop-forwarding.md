---
'@tenphi/eslint-plugin-tasty': minor
---

`tasty/no-styles-prop` no longer reports a component that passes on a `styles` or `*Styles` prop it received (`<InputBox styles={inputBoxStyles} />` in a `TextField({ inputBoxStyles })`), which is how Tasty's docs tell a part with its own states to take its styles.

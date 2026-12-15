---
'@tenphi/eslint-plugin-tasty': minor
---

`tasty/no-classname-prop` and `tasty/no-style-prop` also report the `className` and `style` options of `tasty({ ... })` and `tasty(Base, { ... })`, which give every instance the class or the inline styles. Keep them for a third-party library that needs them, with a local ignore and a reason.

---
'@tenphi/eslint-plugin-tasty': minor
---

`tasty/prefer-shorthand-property` reports `rowGap` and `columnGap` in favor of `gap: '{row} {column}'`, without a fix. `columnGap` is not reported next to `columnCount`, `columnWidth` or `columns`: a multi-column layout is a block, where Tasty's `gap` spaces the children with margins instead of the columns.

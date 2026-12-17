---
'@tenphi/tasty': minor
---

Use `@parent(Group)` to match an ancestor with `data-element="Group"`, or `@parent(Group, >)` for the direct parent. Bare capitalized names inside `@parent()` now match element names. To keep matching `[data-group]`, use `@parent(group)` or `@parent([data-group])`.

Selectors now preserve capitalized words and commas in quoted values. A selector such as `:has(> Control-Group)` matches the entire hyphenated `data-element` value.

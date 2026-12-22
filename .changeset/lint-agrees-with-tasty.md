---
'@tenphi/eslint-plugin-tasty': minor
---

Lint and Tasty now agree on more styles.

- **New reports in `valid-state-key`.** State keys that Tasty reads only in part are errors: a missing operator (`hovered pressed`), an extra `)`, a `^` with nothing after it, and a parenthesis that is never closed (`:is(.a`). Such a key applies in states you did not ask for, so these can fail a lint run that passed before. The states inside `@root()` are now checked after an `@own()` in the same key too: they were skipped.
- **No longer reported.** Vendor pseudo-classes such as `:-webkit-autofill`; ranges over more media and container features, such as `@media(1/1 < aspect-ratio < 2/1)`; and the CSS units that were missing, such as `Q`, `svmin` and `rch`.
- **Clearer messages.** An unusual letter case (`2X`, `RGB()`, `:HOVER`) is still an error, and the message now says how to write it. A comment inside a value gets one error that says to move it out.

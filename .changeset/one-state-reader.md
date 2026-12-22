---
'@tenphi/tasty': patch
---

State keys read nested parentheses at any depth, so `@media(w < calc(10px + 2px))`, `:nth-child(2n+1 of :is(.a, .b))` and `:has(:is(:not(:where(:hover))))` now apply. Before, Tasty misread them and warned. An empty `@media()` is now ignored with a clear warning, instead of matching a `data-media` attribute. The `tasty` command reads `tasty.config` with the same code as the ESLint plugin, so both give the same warnings about it. The `ParsedAdvancedState` type, which nothing uses, is deprecated.

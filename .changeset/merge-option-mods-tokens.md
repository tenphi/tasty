---
'@tenphi/tasty': patch
---

The `mods` and `tokens` options of `tasty(Base, options)` and `tasty({...})` now merge under the instance's, key by key, as `styles` does, and a forwarded `undefined` keeps them; `tasty({ mods })` no longer renders a `mods="[object Object]"` attribute. Replacing a built-in style handler no longer drops a style the remaining built-ins only read, such as a plain `overflow` after you replace `display`, and the warning names it.

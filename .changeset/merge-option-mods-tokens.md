---
'@tenphi/tasty': patch
---

The `mods` and `tokens` options of `tasty(Base, options)` and `tasty({...})` now merge under the instance's, key by key, as `styles` does. An `undefined` value, as a forwarding wrapper passes, keeps the option's key; pass `null` or `false` to clear it. `tasty({ mods })` is typed and no longer renders a `mods="[object Object]"` attribute.

---
'@tenphi/tasty': patch
---

Fix `useStyles()` during SSR without `TastyRegistry`: it now finds the collector `runWithCollector()` binds, as `tasty()` and `computeStyles()` do, so the server HTML is styled and the hydration class list is complete.

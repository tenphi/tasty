---
'@tenphi/tasty': patch
---

`userSelect` now emits `-webkit-user-select` alongside `user-select`, so it takes effect in Safari before 27.3, which supports only the prefixed property. The handler is also available as `styleHandlers.userSelect`.

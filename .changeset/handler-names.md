---
'@tenphi/tasty': minor
---

A handler that replaces a built-in one no longer needs a copy of its style names. Built-in handlers now list them: `defineHandler(styleHandlers.fill.handles, (props) => …)` takes over every name `fill` handles, and `styleHandlers.gap.reads` has the ones a handler only reads.

- `defineHandler()` returns the handler itself, so you can call it, and it has the same `handles` and `reads` lists. Before, it returned a tuple.
- A built-in handler works as a definition. `handlers: { display: styleHandlers.display }` registers it for all of its names, not only for `display`.
- `styleHandlers.*` accept every value a handler can receive, so passing a handler's props on to a built-in one type-checks.
- The internal `__lookupStyles` and `__readStyles` fields are gone.

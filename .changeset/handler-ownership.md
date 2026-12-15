---
'@tenphi/tasty': minor
---

Custom style handlers: each style name now has one handler that handles it, and a handler can read a style without taking it over.

- **`reads`**: a handler definition takes an optional third element, `[names, handler, { reads: [...] }]`, also accepted by `defineHandler(names, handler, { reads })`. The handler receives the styles in `reads` and runs when they change, while the handler of each read style keeps it. The built-in `gap` and `flow` handlers read `display` this way, so replacing `display` no longer breaks `flow` or `gap`.
- **Replacing a built-in**: the names the replaced handler handled and the new one doesn't now render nothing, instead of falling back to a plain CSS alias (`hide: true` used to emit a `hide: true` declaration after replacing `display`). The development warning names them once per handler, after the whole `configure()` call, so a later handler in the same call can take one over.
- **`overflow` moved to the scrollbar handler**, its one writer. Replacing `display` no longer drops `overflow`, `overflow` with `scrollbar: 'always'` no longer emits `overflow` twice, and truncating `textOverflow` with `scrollbar: 'always'` always gives `overflow: hidden` without a scrollbar gutter (it used to depend on handler order). A plain `scrollbar` next to an `overflow` state map is now written once instead of in every state's rule.

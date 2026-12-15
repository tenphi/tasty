---
'@tenphi/tasty': minor
---

Custom style handlers: each style name now has one handler that handles it, and a handler can read a style without taking it over.

- **`reads`**: a handler definition takes an optional third element, `[names, handler, { reads: [...] }]`, also accepted by `defineHandler(names, handler, { reads })`. The handler receives the styles in `reads` and runs when they change, while the handler of each read style keeps it. The built-in `gap` and `flow` handlers read `display` this way, so replacing `display` no longer breaks `flow` or `gap`.
- **Replacing a built-in**: the names the replaced handler handled and the new one doesn't now emit no CSS of their own, instead of falling back to a plain CSS alias (`hide: true` used to emit a `hide: true` declaration after replacing `display`). Handlers that read them still use them. The development warning names them once per handler, after the whole `configure()` call, so a later handler in the same call can take one over.
- **`overflow` has its own handler**, the one writer of the `overflow` property. It reads `textOverflow` and `scrollbar`: truncating text sets `hidden`, then `overflow` applies as written, then `scrollbar: 'always'` sets `scroll`. Replacing `display` or `scrollbar` no longer drops `overflow`, `overflow` with `scrollbar: 'always'` no longer emits `overflow` twice, and truncating `textOverflow` with `scrollbar: 'always'` always gives `overflow: hidden` without a scrollbar gutter (it used to depend on handler order). A plain `scrollbar` next to an `overflow` state map is now written once instead of in every state's rule.

**Custom handlers that replaced `display`:** the docs used to list `overflow`, `flow` and `gap` in the `display` group. A `display` handler that still lists them now replaces their own handlers too, and `styleHandlers.display` no longer writes them. Drop them from the list, or delegate each one to its own handler: `styleHandlers.overflow`, `styleHandlers.flow`, `styleHandlers.gap`.

---
'@tenphi/tasty': minor
---

`rowGap` and `columnGap` are now handled by the `gap` handler, as `paddingTop` is by `padding`, and render in the same class as `gap`.

- **On flex and grid**, a longhand overrides its part of `gap` in one declaration: `{ gap: '1x', columnGap: '2x' }` renders `gap: 8px 16px`. A longhand state map is made exclusive with `gap`, so it no longer emits a second rule that wins only by its place in the stylesheet.
- **On a block**, where `gap` becomes margins on the children, the margins now use the longhands: `{ gap: '1x', rowGap: '3x' }` spaces a column by 24px, instead of rendering a `row-gap` the block ignores. A longhand the flow doesn't use renders its own property, so `columnGap` keeps working in a multi-column layout. `gap: '1x 2x'` on a column now renders `margin-bottom: 8px` instead of the invalid `margin-bottom: 8px 16px`.
- **Without `gap`**, a longhand renders its own property on any layout, as before. A number now gets `px`, as it does in `gap`.
- `normal`, as the whole value, now works in all three, and extra values are ignored with a development warning.

**Custom handlers:** `gap`, `rowGap` and `columnGap` are one group now. Registering a handler for any of them replaces the built-in for all three, and the names it doesn't handle render nothing (the development warning names them): declare all three and delegate to `styleHandlers.gap`. `rowGap` and `columnGap` move from `LAYOUT_CHUNK_STYLES` to `DISPLAY_CHUNK_STYLES`, so a custom handler that reads them should stay with display styles.

The recommended way to vary the parts is still one `gap` with a state map: `gap: { '': '1x', '@media(w >= 640px)': '1x 2x' }`.

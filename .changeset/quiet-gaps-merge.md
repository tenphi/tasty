---
'@tenphi/tasty': minor
---

`rowGap` and `columnGap` are now handled by the `gap` handler and render in the same class. Next to `gap`, a longhand overrides its part of `gap` in the same declaration, instead of in a second rule that wins only by its place in the stylesheet. On a block, the child margins use it. `gap: '1x 2x'` on a block no longer renders the invalid `margin-bottom: 8px 16px`. Registering a custom handler for any of the three now replaces the built-in for all of them, and `rowGap` and `columnGap` move to `DISPLAY_CHUNK_STYLES`.

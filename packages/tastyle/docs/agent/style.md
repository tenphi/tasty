# Style rules

Import from `@tastyle/react`. Check the base and state source. Run `pnpm exec tastyle config` or `harnesspm run tasty:config` in the target package. [Setup issues](check.md)

- Declare `styles` on `tasty()`. Pass flags via `mods`, dynamic values via `tokens`. Extend components accepting `styles`. Otherwise wrap with `tasty({ as: X, styles })`.
- Use project tokens, units and presets. Prefer `fill: '#accent.12'` (12% opacity), `radius: '1r'`, `gap: '$gap'`, `width: '(100% - 2x)'`.
- Last match wins per flat map. Write the default state `_` first, never `''`. Omit it for inherited edits. `__` is the fallback floor, not a default: use it only for an [unknown query or selector](enhance.md).
- `fill` takes one color. Put a second one over it with a plus: `'#surface+#dark.04'`, not `'#surface #dark.04'`. An image goes in `image`.
- Never write a selector as a style key. A state goes into the value. A pseudo-element is a part: `Before: { $: '&::before', content: '""' }`.
- `hovered` reads `data-hovered`. Native hover uses `:hover`. Inside a capitalized part, `hovered` checks the root, `@own(hovered)` the part.

[Lint](lint.md) and test overlapping states in the DOM. [Full reference](reference.md)

# Style rules

Check the base and state source. Run `pnpm exec tastyle config` or `harnesspm run tasty:config` in the target package. [Setup issues](check.md)

- Declare `styles` on `tasty()`. Pass flags via `mods`, dynamic values via `tokens`. Extend components accepting `styles`. Otherwise wrap with `tasty({ as: X, styles })`.
- Use project tokens, units and presets. Prefer `fill: '#accent.12'` (12% opacity), `radius: '1r'`, `gap: '$gap'`, `width: '(100% - 2x)'`.
- Last match wins per flat map. Write the default state `_` first. Omit it for inherited edits. `__` is the fallback floor, not a default: use it only for an [unknown query or selector](enhance.md).
- `hovered` reads `data-hovered`. Native hover uses `:hover`. Inside a capitalized part, `hovered` checks the root, `@own(hovered)` the part.

[Lint](lint.md) and test overlapping states in the DOM. [Full reference](reference.md)

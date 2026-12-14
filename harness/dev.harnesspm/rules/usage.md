# Tasty styles

## Writing styles

- Before you write or review styles, read `ai-agents.md` from the Tasty docs index.
- Use only the tokens, units, presets, recipes and states `tasty:config` lists.
- Style with `tasty()` and `styles`, not `style`. Colors are `#tokens`, sizes are units (`2x`, `1r`): no hex, `rgb()` or `px`.
- `tasty(X, …)` needs `X` to take a `styles` prop; else `tasty({ as: X })`.
- One state map per property, `''` first. Sub-elements are capitalized keys, not nested selectors.

## Checking styles

- `tasty:styles '<json>'` prints its CSS. Both tools load the `setup` in `tasty.config.ts`, or `--setup <module>`.

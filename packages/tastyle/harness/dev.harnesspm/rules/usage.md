# Tasty styles

## Writing styles

- Check names with `tastyle config` or `harnesspm run tasty:config` in the target package. For Node CSS read `agent/node.md`.
- For components read `agent/style.md` and check the base. Use `tasty()` with project tokens. Extend components accepting `styles`.
- One flat map per property. Last match wins. Write the default state `_` first, never `''`. Omit it for inherited edits. `__` is only the fallback floor.
- `fill` takes one color. Layer two as `'#surface+#dark.04'`.

## Checking styles

- `tastyle styles '<json>'` prints CSS (`harnesspm run tasty:styles`). Use `setup` or `--setup <module>`.

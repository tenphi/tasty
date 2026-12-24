# Tasty styles

## Writing styles

- Check project names with `tastyle config` or `harnesspm run tasty:config` in the target package. For Node CSS read `agent/node.md` for `/zero`.
- For components read `agent/style.md` and check the base. Use `tasty()` with project tokens. Extend components accepting `styles`.
- One flat map per property. Last match wins. Write the default state `_` first, omit it for inherited edits. `__` is the fallback floor, only for an unknown query or selector.

## Checking styles

- `tastyle styles '<json>'` prints CSS (`harnesspm run tasty:styles` in harnesspm). Use `setup` or `--setup <module>`.

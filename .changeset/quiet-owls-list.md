---
'@tenphi/tasty': minor
---

Give AI agents and CI the app's real Tasty config.

- New `inspectConfig()` returns a read-only copy of the config in effect: tokens (with the ones presets generate), presets, recipes, states, units, functions, keyframes, properties, font faces and more. It has no side effects and does not lock the config.
- New harness tool `tasty:config` lists the names the app defines, by kind, or the values of one kind: `tasty:config tokens`, `tasty:config recipes card`, `tasty:config states`.
- New harness tool `tasty:config-sync` checks that `tasty.config.ts` lists the names `configure()` defines, and exits with 1 when they drift, so CI can run it.
- New `setup` field in `tasty.config.ts` names the module that calls `configure()`. The harness tools, `tasty:styles` included, load it when no `--setup` is given.
- `tasty:styles` no longer reports a setup that defines only tokens as one that "changed no Tasty config".

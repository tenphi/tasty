---
'@tenphi/tasty': minor
---

Add the `tasty` command line, with the `styles`, `config` and `config-sync` commands that until now ran only as the harness tools `tasty:styles`, `tasty:config` and `tasty:config-sync`. People and CI can run them without harnesspm: `npx @tenphi/tasty config-sync` checks `tasty.config` against `configure()` in CI. Name the scoped package, or use `pnpm exec tasty`: where `@tenphi/tasty` is not installed, `npx tasty` installs another package. `npx @tenphi/tasty --help` lists the commands, and `--version` prints the version.

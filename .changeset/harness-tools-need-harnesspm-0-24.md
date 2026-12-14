---
'@tenphi/tasty': minor
---

The harness tools `tasty:styles`, `tasty:config` and `tasty:config-sync` now run the package's `tasty` command, so they need `@harnesspm/cli` 0.24.0 or later: with an older one, update it (`npm i -D @harnesspm/cli@latest`). They take the same options and print the same output; only the first line of `--help` now names the command, such as `Usage: tasty styles …`. Exit 1 of `tasty:config` (an unknown name) and `tasty:config-sync` (drift) now counts as an answer, not a failure.

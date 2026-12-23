# Diagnose missing styles or configuration

Run the installed `tastyle` in the target package. If it is missing, add it as a dev dependency in the version of `@tenphi/tasty`. Without React, use Node 20.6+ and check the [setup module](node.md). Tools import project code. For untrusted setups or unavailable tools, inspect the setup, validation config and DOM directly.

| Question | Local command | With harnesspm |
| --- | --- | --- |
| Which version and setup loaded? | `pnpm exec tastyle config` | `harnesspm run tasty:config` |
| Is the token defined? | `pnpm exec tastyle config tokens '#accent'` | `harnesspm run tasty:config tokens '#accent'` |
| What CSS is generated? | `pnpm exec tastyle styles '{"border":"#accent"}'` | `harnesspm run tasty:styles '{"border":"#accent"}'` |
| Do lint and runtime names agree? | `pnpm exec tastyle config-sync` | `harnesspm run tasty:config-sync` |

Run harnesspm through the project’s package manager. Respect its trust settings.

## No setup or missing token

1. Check the reported setup. If missing, locate `configure()` or the exported options. Try `pnpm exec tastyle config --setup ./src/tasty-setup.mjs` with that path.
2. Relative `setup` paths start at the declaring config. Lint reads configs up to the nearest `package.json` and follows `extends`. Without a package config, the CLI can inherit `setup` from the nearest config up to the repo root. [Loading TypeScript and shared packages](../configuration.md#setup-the-module-that-calls-configure)
3. Check local `tokens` props. Search with `pnpm exec tastyle config tokens --search accent` before adding names.

## Styles compile but look wrong

Check warnings, the merged map, rendered attributes, matching selector and computed token. `hovered` needs `data-hovered`. Pass local tokens to portals explicitly. [Debug in the browser](debug.md)

## Config drift

`config-sync` exits with 0 for checked lists in sync, 1 for drift and 2 if comparison fails.

- **Missing config** — To share lint lists too, set `extends: '../../tasty.config.mjs'` in `packages/app/tasty.config.mjs` if that root config defines the intended names.
- **Name mismatch** — Compare imports, plugin output and [validation lists](system.md#validation). Correct the source, rerun per package and verify rendering.

# Use the installed docs and tools

Work from the package containing the target component. Check its installed `@tastyle/react` version and follow its package manager. In monorepos the harness can expose a different version. Confirm the setup and version reported by each tool.

## Find the docs

- With harnesspm follow the `tasty:docs` entry in project instructions. `pnpm exec harnesspm help tastyle` shows the effective rule, including project patches.
- Without it, start at `node_modules/tastyle/docs/llms.txt` in the consuming workspace. Follow relative links from the file containing them.

## Connect harnesspm

Only when setting up the harness, use the existing project installation or initialize once from the repo root with `npx -y @harnesspm/cli init`. The Tasty tools require harnesspm 0.24.0+. Run `pnpm exec harnesspm sync` after dependency or harness changes. Review generated changes.

The tools stay off until a person trusts `tastyle`. Ask them to run `npx -y @harnesspm/cli approve` in their own terminal, or to agree to this entry in `harnesspm.json`. Never grant trust yourself.

```json
{ "trust": { "tastyle": true, "@tastyle/eslint-plugin": true } }
```

## Check a project

Use installed commands for trusted setups. Without React, use a [setup free of React imports](node.md). These examples assume `#accent` is a project token.

```sh
pnpm exec harnesspm run tasty:config tokens '#accent'
pnpm exec harnesspm run tasty:styles '{"border":"#accent"}'
pnpm exec harnesspm run tasty:config-sync
```

`pnpm exec harnesspm run tasty-lint:check src/Receipt.tsx` runs only the Tasty [lint rules](lint.md).

Without harnesspm use `pnpm exec tastyle config`, `pnpm exec tastyle styles` and `pnpm exec tastyle config-sync` with the same arguments.

If scripts are blocked, inspect project files and DOM directly. A missing setup means the project vocabulary is unknown. [Resolve setup and config drift](check.md)

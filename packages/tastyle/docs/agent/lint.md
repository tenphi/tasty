# Fix a Tasty lint failure

Run project lint on the affected file. With harnesspm, `harnesspm run tasty-lint:check <file>` runs only the Tasty rules. Note the rule ID and the installed `@tastyle/eslint-plugin` version. For `tasty/<rule>` read only its `docs/rules/<rule>.md` in that package.

## First install

If missing, add `@tastyle/eslint-plugin` as a dev dependency. It needs ESLint 9 or later, or [Oxlint](https://github.com/tenphi/tasty/blob/main/packages/eslint-plugin/README.md#oxlint). Merge its preset into the existing flat config. Keep the project’s TypeScript parser and file patterns.

```js
import tasty from '@tastyle/eslint-plugin';

export default [tasty.configs.recommended];
```

Confirm the file is included with `pnpm exec eslint --print-config src/Receipt.tsx`. Check the actual rules and paths. Preserve the project's strictness. A `tasty()` call is checked only when it is imported from a `@tastyle` package or from a module in `importSources` of `tasty.config`.

## Route by rule

- `valid-state-key` on `''` — The default state is `_`. `''` is the key of Tasty 3. If a whole project has it, run `npx tastyle migrate` instead of editing by hand. [Migration](upgrade.md)
- `prefer-fill-mix` — `fill` takes one color. `--fix` writes `'#surface+#dark.04'`.
- `valid-color-token`, `valid-preset`, `valid-recipe` — Check spelling, local definitions and [runtime versus lint names](check.md#config-drift). `#accent.12` needs `#accent`. Adding a name to lint alone supplies no color.
- `no-nested-selector` — Write a state in the value of a style, and a pseudo-element or another element as a [part](parts.md) with `$`: `Before: { $: '&::before', content: '""' }`. [Selectors](../dsl.md#selector-affix-)
- `no-runtime-styles-mutation`, `no-style-spread` — Use literal styles, [state flags](logic.md) or [dynamic tokens](tokens.md).
- `no-styles-prop` — Define a reusable extension. Check whether a forwarded part override is intended. [Component API](props.md)
- `require-default-state`, `valid-default-state-order` — For an owned map put `_` first, or second after a `__`. Before adding `_`, check for an [inherited edit](override.md). There it replaces the parent map.
- `valid-custom-unit`, `valid-directional-modifier` — Check configured units and [direction groups](values.md).

Re-run the same lint command and verify the component in the failing state. Keep valid project names and state priority intact.

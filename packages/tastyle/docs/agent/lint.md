# Fix a Tasty lint failure

Run project lint on the affected file. Note the rule ID and the installed `@tenphi/eslint-plugin-tasty` version. For `tasty/<rule>` read only its `docs/rules/<rule>.md` in that package.

## First install

If missing, add `@tenphi/eslint-plugin-tasty` as a dev dependency. Merge its preset into the existing flat config. Keep the project’s TypeScript parser and file patterns.

```js
import tasty from '@tenphi/eslint-plugin-tasty';

export default [tasty.configs.recommended];
```

Confirm the file is included with `pnpm exec eslint --print-config src/Receipt.tsx`. Check the actual rules and paths. Preserve the project's strictness.

## Route by rule

- `valid-color-token`, `valid-preset`, `valid-recipe` — Check spelling, local definitions and [runtime versus lint names](check.md#config-drift). `#accent.12` needs `#accent`. Adding a name to lint alone supplies no color.
- `no-runtime-styles-mutation`, `no-style-spread` — Use literal styles, [state flags](logic.md) or [dynamic tokens](tokens.md).
- `no-styles-prop` — Define a reusable extension. Check whether a forwarded part override is intended. [Component API](props.md)
- `require-default-state`, `valid-default-state-order` — For an owned map put `''` first after any `_`. Before adding it, check for an [inherited edit](override.md). Adding a default there replaces the parent map.
- `valid-custom-unit`, `valid-directional-modifier` — Check configured units and [direction groups](values.md).

Re-run the same lint command and verify the component in the failing state. Keep valid project names and state priority intact.

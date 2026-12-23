# Migrate from Tasty 2 to 3

Use for a v2 consumer moving to v3. Check installed versions and the target lockfile. Capture a representative component, its interactive states and initial CSS before updating. Keep changes scoped to Tasty calls and imports.

```sh
rg '@tenphi/tasty/next|hydrateTastyCache|getCssText|setFuncs'
rg '@properties|@fontFace|@counterStyle|funcs:|fontFace:|counterStyle:'
```

Use the project’s package manager to update the target workspace to `@tenphi/tasty@^3`. Check peer compatibility before updating related tools.

1. **Style declarations** — Use `@property`, `@font-face` and `@counter-style`. In `configure()` use `properties`, `fontFaces`, `counterStyles` and `functions`. Keep `@keyframes`.
2. **Directions** — Split `padding: '2x 4x top right'` into `padding: '2x top, 4x right'`. Leave ordinary `'2x 4x'` alone. Run in development to catch ignored values.
3. **Imports** — Next.js extraction moves to `@tenphi/tasty/zero/next`. The SSR integration uses `@tenphi/tasty/ssr/next`. Replace `hydrateTastyCache` with `hydrateTastyClasses`. Check [renames](../migration-v3.md#at-a-glance) and [removed exports](../migration-v3.md#5-removed-exports).
4. **Behavior** — Repeated runtime `configure()` calls merge collections by key. Check any setup that relied on clearing a collection. `theme` now sets `data-theme`. [Other changes](../migration-v3.md#8-behavior-changes-that-are-not-renames)

Run typecheck, lint, [config checks](check.md), tests and a clean production build. Compare the representative states, directions and first paint. Rebuild any extracted CSS and verify hydration.

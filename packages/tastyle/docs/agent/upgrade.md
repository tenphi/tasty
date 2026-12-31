# Migrate from Tasty 3 to 4

Use for an app or a UI library on `@tenphi/tasty` 3. A project on version 2 goes to 3 first: [v2 → v3](../migration-v3.md). The [guide](../migration-v4.md) has the details of each step.

In Tasty 3, `''` is the default state and `_` applies under every state. In Tasty 4, these keys are `_` and `__`. Let the command rename them, never search and replace: a leftover `_` changes styles without a message. In a state, `&` is read before `|`, `^` and the comma now, so `a | b & c` of Tasty 3 is `(a | b) & c`. The command adds these parentheses.

1. **Prepare** — The command needs Tasty 3 installed. If `package.json` names `@tastyle/*` in place of `@tenphi/tasty` already, restore it and the lockfile, and install. If a UI library built on Tasty has no version for Tasty 4, [read this first](../migration-v4.md#a-ui-library-and-its-apps). On the latest 3.x, run the linter with its fixes. Move to the [new minimum versions](../migration-v4.md#minimum-versions), with the newest patch of Next.js. Commit.
2. **Save the report** — Run this on the whole package or repository. It changes nothing. With Yarn Plug'n'Play, write `yarn dlx` in place of `npx`.

   ```sh
   npx tastyle migrate --dry-run | tee ../tasty-4-report.txt
   ```

3. **Migrate** — Run the command once, without `--force`. Commit its result on its own.

   ```sh
   npx tastyle migrate
   ```

4. **Install** — If the report has the heading "Upgrade these in the same change", update what it lists, such as `@tenphi/glaze` to 3.6 or later. With pnpm, `pnpm exec tastyle` needs `tastyle` in `devDependencies`. Install, run the formatter, and commit.
5. **Fix the report** — It gives file and line. The maps under "This may be a state map" are not renamed. Rename the ones whose keys are states of one style, `_` to `__` first. Leave a table that code reads by `''`, such as styles for each status, and return a renamed one to `''`. Change code that reads the keys to `'_'`. In a state that code joins, put a part that can have an `|` in parentheses: `` `(${state}) & selected` ``. Under "Not read" (MDX, Astro, Vue, JSON), change only the listed lines, and only if they are state maps: `_` to `__` first, then `''` to `_`, and the parentheses. Change CI files and scripts that run `tasty` to `tastyle`. Check each style whose meaning changed: in a map, `undefined` and `null` no longer mean "no value", so write `false`. `paddingTop`, `maxWidth` and the like no longer reset the other sides and limits.
6. **Check types and lint** — Run typecheck, then [lint](lint.md) with its fixes.
7. **Search for the rest** — Run every search in [step 4 of the guide](../migration-v4.md#4-fix-the-rest). No message tells you about these: `key ? a : b`, `name || 'default'`, sorted keys, states joined from parts, `typeof x === 'function'` on a component, `useState<ComponentType>(Component)`, `background` next to `background*` styles that come from props, `transition` with `fill`, capitals in names, and a number in `lineHeight` that comes from a prop or a variable. Then read the parts of [Special cases](../migration-v4.md#special-cases) that fit the project, such as server rendering, extraction, custom handlers and tests.
8. **Test** — Run [config checks](check.md), tests and a clean production build. Class names in snapshots change. Fix what Tasty warns about in development: a key that it can't read is ignored now. Compare states, backgrounds, animations and first paint with the old version.

Migrate a UI library before its apps, as a new major version with React 19 in its peer range. If it publishes types, list `@tastyle/core` next to `@tastyle/react`. In an app that passes styles to it, run the command before you install the new library, and update both in one change. Migrate a branch with Tasty 3 code before you merge it. [Libraries](../migration-v4.md#a-ui-library-and-its-apps) · [Branches](../migration-v4.md#branches-with-tasty-3-code) · [Errors](../migration-v4.md#errors-and-what-to-do)

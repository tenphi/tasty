# submit-changes

Submit changes by creating a changeset, committing, and pushing. Follow these steps **in order**.

## 1. Create a changeset

Create a changeset file directly (non-interactive):

- Create a markdown file in `.changeset/` with a random kebab-case name (e.g. `.changeset/bright-dogs-fly.md`).
- Format:

```markdown
---
'@tastyle/core': patch
---

Short description of what changed.
```

- Name the package the change is in, such as `@tastyle/core` for `packages/core` or `@tastyle/eslint-plugin` for `packages/eslint-plugin`. When several change, create one file for each. The packages in the `fixed` group of `.changeset/config.json` always get one common version.
- Use `patch` for fixes and small changes, `minor` for new features and other more significant changes. Do not use `major` unless explicitly asked.
- The description should be a concise user-facing summary (what changed, not how).

## 2. Typecheck

Run `pnpm typecheck`. **Stop and report the error if it fails** — do not proceed to formatting or committing.

## 3. Lint

Run `pnpm lint`. **Stop and report the error if it fails** — do not proceed to formatting or committing.

For a change in `packages/eslint-plugin`, run the plugin's checks instead of steps 2–6: they are in its [`AGENTS.md`](../../packages/eslint-plugin/AGENTS.md).

## 4. Test

Run `pnpm build && pnpm test`. **Stop and report the error if it fails** — do not proceed to formatting or committing.

## 5. Format code

Run `pnpm format` to format code before committing.

## 6. Check bundle size

Run `pnpm size`. **If `size-limit` fails** (a bundle exceeds its limit), increase the failing limit(s) in `.size-limit.js` by **1 kB** above the reported size, then re-run `pnpm size` to confirm it passes. Include that change in the commit.

## 7. Commit

Use **Conventional Commits** format:

```
type(scope): short description
```

- Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `perf`, `ci`
- Scope is optional — use it when changes are isolated to a specific module (e.g. `fix(parser): ...`).
- Keep the message as short as possible.
- Include the changeset file in the same commit.
- Do not include markdown files that are not in the repo yet and wasn't staged manually by the user.

## 8. Push

- **Never push to `main`**. Verify the current branch first.
- If on `main`, stop and warn the user.
- Push with `git push -u origin HEAD`.

# submit-changes

Submit changes by creating a changeset, committing, and pushing. Follow these steps **in order**.

## 1. Create a changeset

Create a changeset file directly (non-interactive):

- Create a markdown file in `.changeset/` with a random kebab-case name (e.g. `.changeset/bright-dogs-fly.md`).
- Format:

```markdown
---
'@tenphi/tasty': patch
---

Short description of what changed.
```

- Name the package the change is in: `@tenphi/tasty`, `tastyle` for `packages/tastyle`, or `@tenphi/eslint-plugin-tasty` for `packages/eslint-plugin`. When several change, create one file for each.
- Use `patch` for fixes and small changes, `minor` for new features and other more significant changes. Do not use `major` unless explicitly asked.
- The description should be a concise user-facing summary (what changed, not how).

## 2. Typecheck

Run `pnpm typecheck`. **Stop and report the error if it fails** — do not proceed to formatting or committing.

## 3. Lint

Run `pnpm lint`. **Stop and report the error if it fails** — do not proceed to formatting or committing.

For a change in `packages/eslint-plugin`, run the plugin's checks instead of steps 2–5: they are in its [`AGENTS.md`](../../packages/eslint-plugin/AGENTS.md).

## 4. Format code

Run `pnpm format` to format code before committing.

## 5. Build and check bundle size

Run `pnpm build && pnpm size`. **If `size-limit` fails** (a bundle exceeds its limit), increase the failing limit(s) in the `"size-limit"` array in `package.json` by **1 kB** above the reported size, then re-run `pnpm size` to confirm it passes. Include the `package.json` change in the commit.

## 6. Commit

Use **Conventional Commits** format:

```
type(scope): short description
```

- Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `perf`, `ci`
- Scope is optional — use it when changes are isolated to a specific module (e.g. `fix(parser): ...`).
- Keep the message as short as possible.
- Include the changeset file in the same commit.
- Do not include markdown files that are not in the repo yet and wasn't staged manually by the user.

## 7. Push

- **Never push to `main`**. Verify the current branch first.
- If on `main`, stop and warn the user.
- Push with `git push -u origin HEAD`.

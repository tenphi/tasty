---
'@tenphi/eslint-plugin-tasty': patch
---

The `tasty-lint:check` harness tool declares its usage, so `harnesspm help tasty-lint:check` shows its arguments and options without running it. harnesspm now counts `check`'s exit 1 (lint errors) and the `check-edit` hook's exit 2 (problems handed to the agent) as answers, not failures.

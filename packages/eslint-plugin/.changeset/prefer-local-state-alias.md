---
'@tenphi/eslint-plugin-tasty': minor
---

New rule `tasty/prefer-local-state-alias`, a warning in the recommended and strict presets. It reports a string constant used only in the state keys of one styles object (`fill: { [MOVING]: '#surface' }`) and suggests declaring it there as a local state alias (`'@moving': '…'`), which renders the same CSS. Exported constants, constants shared by several components or variants, and template-key interpolations that are neither the whole key nor in their own parentheses are not reported.

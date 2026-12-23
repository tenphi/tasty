---
name: glaze-theme
description: Create, change and verify Glaze palettes, brand colors and contrast for the Next.js app, playground examples and Cookbook docs in tasty.style.
---

# Choose the theme for the surface you are editing

- For `app/`, read and follow the installed Glaze skill at `node_modules/@tenphi/glaze/harness/skills/glaze-theme/SKILL.md`. The app uses `app/theme.ts` and the homepage palette. The standalone playground examples use `app/playground/examples/default-config.ts`.
- For `docs/`, read and follow Cookbook’s version at `node_modules/@tenphi/cookbook/harness/skills/glaze-theme/SKILL.md`. Edit the theme in `docs/docs.config.ts` and run the Cookbook commands from `docs/`.

Run `pnpm exec harnesspm run glaze:inspect` with the changed theme module. Check light, dark and both high-contrast variants.

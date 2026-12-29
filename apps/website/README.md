# Tasty Website & Showcase

Official website and interactive showcase for [`@tastyle/react`](https://github.com/tenphi/tasty) — a styling engine for design systems. Tasty can generate CSS for any framework at build time and offers a component API for React.

This project serves as both the public-facing landing page for Tasty and a production-grade demonstration of its capabilities: a static export with extracted CSS, OKHST color theming via [`@tenphi/glaze`](https://github.com/tenphi/glaze), responsive state maps, sub-element styling, and more.

## Tech Stack

- **[Next.js 16](https://nextjs.org/)** — App Router, exported as static pages
- **[React 19](https://react.dev/)** — server and client components
- **[@tastyle/react](https://github.com/tenphi/tasty)** — styling engine (runtime + SSR)
- **[@tenphi/glaze](https://github.com/tenphi/glaze)** — OKHST color theme generator with WCAG contrast solving
- **[UniAria](https://github.com/tenphi/uniaria)** — the behavior of selects, tabs, sliders and other controls on the homepage and in the playground
- **[Shiki](https://shiki.style/)** — syntax highlighting with a custom Tasty DSL grammar
- **[Cookbook](https://cookbook.tenphi.me)** — the `/docs` site, built with Astro from the local lessons and installed Tasty reference
- **TypeScript**, **ESLint**, **Prettier**

## Features Demonstrated

- **SSR hydration** — `TastyRegistry` from `@tastyle/react/ssr/next` collects and inlines dynamic styles during server rendering
- **Custom state aliases** — `@mobile`, `@tablet`, `@desktop`, `@dark`, `@high-contrast`, `@reduce-motion` mapped to media/container/root queries
- **OKHST color palette** — light, dark, and high-contrast schemes generated with `@tenphi/glaze`, including WCAG AA/AAA contrast solving
- **Theme & contrast switching** — runtime toggle via `data-schema` and `data-contrast` root attributes, with `prefers-color-scheme` / `prefers-contrast` fallback
- **Sub-element styling** — nested element selectors via `$` key (e.g., `Logo`, `LogoMark`)
- **Responsive state maps** — per-breakpoint value overrides in style objects
- **Variants** — looks of one component with the `variants` key, as in `app/ui/Button.tsx`
- **Custom Shiki grammar** — Tasty DSL syntax highlighting in code examples

## Getting Started

**Prerequisites:** Node.js 22.18+ (see `.nvmrc`), pnpm 11

```bash
git clone https://github.com/tenphi/tasty.git
cd tasty
pnpm install
pnpm website dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

`pnpm website <script>` runs a script of this package from the repository's root. The commands below run in `apps/website`.

## Versions and deployment

The website runs **published** versions of Tasty, Glaze and the ESLint plugin, never the code in this repository: the playground's downloads pin what the site runs, and the docs describe what people can install. The versions are in the `website` catalog of [`pnpm-workspace.yaml`](../../pnpm-workspace.yaml).

- [`website.yml`](../../.github/workflows/website.yml) checks pull requests that touch the website or the lockfile, and deploys to GitHub Pages from `main`. While the catalog names a snapshot, it builds the site but doesn't deploy it.
- [`website-bump.yml`](../../.github/workflows/website-bump.yml) runs after each release of Tasty or Glaze, every day, and when a person starts it. It updates the catalog, checks and builds the site, commits to `main` and deploys. The Tasty packages move together, with the ESLint plugin. From a snapshot, it moves to the newest release. A new major version is left for a person.
- Dependabot updates everything else. After one of its pull requests changes a package with a harness, run `pnpm website exec harnesspm sync` and commit the result.

## Editing the docs

Run `pnpm dev:docs` for the Cookbook site. The human guides live in `docs/pages/`. Add a navigation entry in `docs/docs.config.ts` and preserve existing heading IDs with aliases or section redirects. Use file-backed fences for runnable examples. The package README, directory and reference come from the published `tastyle`. Edit those in [`packages/tastyle/docs`](../../packages/tastyle/docs) and the [README](../../packages/tastyle/README.md) next to it: they reach the site when it moves to the release that has them. The installed task index and the public `/docs/llms.txt` have separate audiences.

Edit the sandbox examples in `docs/examples/`. Run `pnpm build:docs-examples` after changing their source during development. A separate Node process compiles Tasty styles with Glaze palettes so the demos cannot overwrite Cookbook's theme. Both docs commands generate `docs/previews.mjs` before starting Astro.

Use `pnpm validate` for a production build, including the reference, redirect and example checks. After an engine upgrade, review changes to the references and check old bookmarks before accepting the new pin. To roll back a publication, revert the website change and redeploy its previous lockfile and content together.

## Working with the package harnesses

`pnpm install` syncs HarnessPM. Run `pnpm exec harnesspm status` to see the loaded packages. If it lists pending permissions, review them in your terminal with `pnpm exec harnesspm approve`. Run `pnpm exec harnesspm sync` after changing dependencies or harness settings.

```bash
pnpm exec harnesspm help
pnpm exec harnesspm run tasty:config
pnpm exec harnesspm run tasty-lint:check app
pnpm exec harnesspm run glaze:inspect ./app/home/theme.ts#homeTheme
pnpm exec cookbook doctor --root docs
pnpm check:harness
```

The check verifies the committed HarnessPM files, runs strict Tasty lint and the Glaze color audit, then checks the Tasty configurations of the app and the playground examples, and the contrast floors for the app, homepage, playground examples and Cookbook docs. The examples and docs each have a package boundary so their validation uses their own theme and presets. The overrides in `pnpm-workspace.yaml` keep Cookbook on the same Glaze version as the app. Cookbook brings its own Tasty and ESLint plugin.

## Scripts

| Command              | Description                                                       |
| -------------------- | ----------------------------------------------------------------- |
| `pnpm dev`           | Start Next.js dev server                                          |
| `pnpm build`         | Production build                                                  |
| `pnpm check:harness` | Check package rules, configuration and color contrast             |
| `pnpm validate`      | Typecheck, run Cookbook doctor, build and check the exported docs |
| `pnpm dev:docs`      | Start docs dev server                                             |
| `pnpm build:docs`    | Build docs only                                                   |
| `pnpm start`         | Serve the exported site from `out`                                |
| `pnpm lint`          | Run ESLint                                                        |
| `pnpm lint:fix`      | Run ESLint with auto-fix                                          |
| `pnpm format`        | Format with Prettier                                              |
| `pnpm format:check`  | Check formatting                                                  |
| `pnpm hygiene`       | Lint + format check                                               |
| `pnpm hygiene:fix`   | Auto-fix lint + format                                            |

## Project Structure

```
app/
  layout.tsx              # Root layout — imports SSR registry and global styles
  page.tsx                # Home page — composes all sections
  brand.mjs               # Brand colors shared by the homepage, playground and docs
  theme.ts                # Shared Glaze color palette
  design-system.ts        # Tasty tokens and presets shared with validation
  states.ts               # Shared custom state aliases (used by both configs)
  tasty-config.ts         # Runtime Tasty config, units and global styles
  tasty-registry.tsx      # SSR style registry (TastyRegistry wrapper)
  home/                   # Homepage sections, shared controls and typography
    Home.tsx              # Page theme and shared accent selection
    Hero.tsx              # Headline and cursor illustration
    Brief.tsx             # Interactive request and agent edit
    StateExample.tsx      # Fill state maps and generated CSS
    FlavorField.tsx       # Shared field used by the three examples
    ContainerExample.tsx  # Resizable container queries
    BrandExample.tsx      # Scoped tokens and CSS feature queries
    Benchmark.tsx         # Styling engine benchmark results
    Workflows.tsx         # Agent tools, rendering modes and getting started
  components/             # Shared appearance controls and playground header
    Header.tsx            # Playground navigation
    TastyLogo.tsx         # Soft serve mark using the current accent and ink
    ThemeSwitcher.tsx     # Light/dark toggle
    ContrastSwitcher.tsx  # Normal/high-contrast toggle
  playground/             # Playground and its examples
  ui/                     # Reusable UI primitives
    Button.tsx, Card.tsx, Badge.tsx, Tabs.tsx, Grid.tsx,
    Text.tsx, Link.tsx, Space.tsx, CodeBlock.tsx, Switcher.tsx, ...
  lib/
    shiki.ts              # Shiki highlighter setup
    shiki-theme.ts        # Custom theme using Tasty color tokens
    tasty.tmLanguage.json # TextMate grammar for Tasty DSL
docs/                     # Cookbook site: guides, previews and settings
public/
  tasty.svg               # Light logo for the docs
  tasty-dark.svg          # Dark logo for the docs
next.config.ts            # Next.js config
```

## How Tasty is Integrated

All site styling goes through Tasty. Glaze supplies the color tokens for light, dark and high-contrast modes. `app/design-system.ts` shares tokens and presets between the runtime and `tasty.config.ts`, which the editor and ESLint use for validation. The example config in `app/playground/examples/default-config.ts` mirrors the brand colors in `app/brand.mjs` so downloaded projects can run independently.

`TastyRegistry` collects styles during server rendering. After the static export, `scripts/extract-tasty-css.mjs` writes shared and page-specific stylesheets. On the client, Tasty handles component states and live token changes.

## License

MIT

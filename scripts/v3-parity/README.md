# Parity with v3

Version 4 moves Tasty into packages. The moves must change no generated CSS and no class name. This check proves it: it renders the same styles with the published `@tenphi/tasty@3.27.1` and with the build in this repository, and compares the texts character by character.

It is a tool for the work on v4. Delete it before the release, see [Removing it](#removing-it).

## Run it

```bash
pnpm build
pnpm check:v3-parity                  # both halves, about a minute
pnpm check:v3-parity --only node      # or `chromium`
pnpm check:v3-parity --self-test      # does it notice faults? seconds
pnpm check:v3-parity --corpus ../styles.json
```

The Chromium half needs the browser that `pnpm test:setup` downloads.

A difference is printed with its output, its item in the corpus, and the text of both sides around the first character that differs. `docs #12` is the entry at index 12 of `styles` in `corpus/docs.json`. Any difference makes the command fail.

## What it compares

| Output                                  | What is compared                                                                                                                    |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `rules`                                 | `renderStyles()`, with and without a selector                                                                                       |
| `inline CSS`                            | `computeStyles()` without a collector                                                                                               |
| `collected CSS`                         | `computeStyles()` with the server collector: each item, then the whole sheet                                                        |
| `markup`                                | HTML and CSS of `tasty()` components rendered on a server                                                                           |
| `Server Components`                     | The Flight output of `tasty()` components: one request for each item, then one for all                                              |
| `tastyStatic, file mode`, `inject mode` | The code and the CSS that the Babel plugin writes                                                                                   |
| `configuration`                         | Class names and CSS under each recorded `configure()` call                                                                          |
| `Chromium, CSS rules`, `CSS text`       | What Tasty writes to the page through `insertRule()` or as text, and what the browser reads back                                    |
| `Chromium, tasty()`, `hydrated`         | HTML and CSS of all components in one tree, mounted and updated, on an empty page and on one that already has the classes of 3.27.1 |
| `warnings`, `Chromium, warnings`        | Everything written to the console                                                                                                   |

The styles come from the corpora below, and from `scenarios.mjs`: a page with the style functions, component options and configurations with functions in them, and `tastyStatic()` with a base in another file.

Only these parts of a text may differ: the name of the package, which includes the specifier of the inject module, and the temporary folder in the errors of the Babel plugin. No output has generated ids in it.

## What it does not prove

- That the CSS is right: both sides can have the same bug.
- Anything about Astro, Next.js, the programmatic `zero` API, the helper that inject mode calls in the browser, `tastyDebug`, types, bundle size or speed. Other checks and tests cover those.
- What happens in Firefox, in Safari or with React 18.

The order of rules can depend on the calls before: one that finds a warm cache can return them in another order. Both sides make the same calls in the same order, so when only the order differs, look at the caches first.

## Self-test

`--self-test` puts one fault at a time into the current build while it loads: another CSS value, other class names, and two copies of core, which is what a mistake in the split of the packages would give. Every output that a fault reaches must then differ.

## After the split

`sides.mjs` is the only file that knows package names and paths in `dist/`. Give `current` the new `entries`, `staticImport` and `packages` there. Take `core` and `ssr` from the core package itself, not from a re-export in the React package: the self-test copies only the files that import each other by a relative path.

## Corpora

Every `.json` file in `corpus/` is one corpus. `--corpus` takes a file in the same format, for styles that can't be in this repository.

```json
{
  "configure": [{ "units": { "bw": "var(--border-width)" } }],
  "styles": [{ "padding": "2x" }, [".card::before", { "content": "''" }]],
  "configs": [{ "namePrefix": "app-" }]
}
```

- `styles`: styles objects, each alone or in a pair with the selector to render it for.
- `configure`: the `configure()` calls to make before the styles. Optional.
- `configs`: configurations to try one by one, each with the same few styles. Optional.
- `"<undefined>"`, `"<NaN>"` and `"<Infinity>"` stand for the values that JSON does not have.

They were recorded once, from the code of 3.27.1:

- `tests.json`: the arguments of `renderStyles()`, `computeStyles()` and `configure()` in a run of the Node and browser tests, logged by a Vite plugin. The tests of the harness and of the public API were left out.
- `website.json` and `playground.json`: the options of every `tasty()` call and the configuration of the website and of the playground's examples, logged by a stand-in for `@tenphi/tasty` while their modules loaded.
- `docs.json` and `plugin.json`: the literal styles objects in the code blocks of the documentation, and in the code that the ESLint plugin's tests lint, found with Babel.

Duplicates are gone, and so is everything with a function in it: `scenarios.mjs` has those.

## Removing it

Delete this folder, the `check:v3-parity` script and the `tasty-v3` and `react-server-dom-webpack` dependencies in `package.json`, their settings in `pnpm-workspace.yaml`, the steps in `.github/workflows/ci.yml`, and the row in `AGENTS.md`.

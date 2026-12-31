# Recorded styles of Tasty 3

The tests of `tastyle migrate` run the command on every entry of `styles` in this folder.

Each `.json` file is one corpus:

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

All but one were recorded once, from the code of 3.27.1:

- `tests.json`: the arguments of `renderStyles()`, `computeStyles()` and `configure()` in a run of the Node and browser tests, logged by a Vite plugin. The tests of the harness and of the public API were left out.
- `website.json` and `playground.json`: the options of every `tasty()` call and the configuration of the website and of the playground's examples, logged by a stand-in for `@tenphi/tasty` while their modules loaded.
- `docs.json` and `plugin.json`: the literal styles objects in the code blocks of the documentation, and in the code that the ESLint plugin's tests lint, found with Babel.

Duplicates are gone, and so is everything with a function in it.

`case.json` is written by hand: URLs, strings, names and keywords with capitals, which are rare in the others.

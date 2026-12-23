# Tasty

Tasty is a styling engine for design systems. Each style property can hold a map of states, and the last state that matches wins: Tasty compiles that order into CSS selectors that never overlap. The same styles become CSS at build time, on the server or in the browser.

Start with the [Tasty README](packages/tastyle/README.md), or try the [live example](https://tasty.style/#how-it-works) and the [playground](https://tasty.style/playground).

## Packages

| Package                                                                                    | Folder                                                    | What it is                                                            |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------- | --------------------------------------------------------------------- |
| [`@tenphi/tasty`](https://www.npmjs.com/package/@tenphi/tasty)                             | [`src`](src)                                              | The engine, its React API, build-time extraction and server rendering |
| [`tastyle`](https://www.npmjs.com/package/tastyle)                                         | [`packages/tastyle`](packages/tastyle)                    | The command line, the documentation and the harness for AI agents     |
| [`@tenphi/eslint-plugin-tasty`](https://www.npmjs.com/package/@tenphi/eslint-plugin-tasty) | [`packages/eslint-plugin`](packages/eslint-plugin#readme) | The ESLint and Oxlint plugin that checks styles                       |

[`apps/website`](apps/website) is the code of [tasty.style](https://tasty.style).

## Documentation

- [tasty.style/docs](https://tasty.style/docs/): lessons with live examples
- [Reference pages](packages/tastyle/docs/README.md) in this repository
- [Changelog](CHANGELOG.md)

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) covers the setup, the checks and the releases. Report a vulnerability as [SECURITY.md](SECURITY.md) describes, not in a public issue.

## License

[MIT](LICENSE)

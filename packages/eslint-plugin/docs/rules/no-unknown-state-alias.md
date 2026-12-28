# tasty/no-unknown-state-alias

Reports an `@name` state alias that neither your config nor the styles define, wherever it is in a state key.

**Presets:** error in recommended and strict. **Fix:** none.

**On Tasty 3**, state maps have other keys. Read [the page for Tasty 3](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/no-unknown-state-alias.md) instead.

## Why

Tasty ignores a key with an alias that it doesn't know, so its value never applies. It warns about it only when the component renders.

## Examples

```js
// ❌ State key "@drak" is not valid: "@drak" is not defined in configure({ states }) or in these styles. Tasty ignores this key. Lint knows @dark.
padding: { _: '4x', '@drak': '2x' }

// ❌ The same alias inside a compound key
padding: { _: '4x', 'hovered & @drak': '2x' }

// ✅ A local alias
tasty({
  styles: {
    '@compact': 'size=small',
    padding: { _: '4x', '@compact': '2x' },
  },
});
```

## Checks

Compound keys are parsed, so each alias is checked wherever it appears: `'@dark | hovered'`, `'hovered & @dark'`, `'(@dark | hovered)'`, `'@root(@dark)'`.

An alias is known when it is:

- listed in `states` in `tasty.config.*`. List there each alias that your app defines with `configure()`;
- a local alias: an `@name: '<state>'` key of the object, or of an enclosing sub-element up to the root. A variant also has the aliases of the `styles` next to `variants`. A `mergeStyles(...)` argument stands for the merged object, so aliases from every object argument count, and a `mergeStyles` call used as a sub-element value also sees the styles around it.

The value of a local alias is checked too, because it can name another alias.

The rule does nothing where the alias can be defined out of its sight:

- without `states` in the config;
- in styles that extend a component or other styles, such as `tasty(Button, { … })` and `<Button styles={{ … }} />`, and in styles with a spread;
- in a style prop in JSX.

## Options

None.

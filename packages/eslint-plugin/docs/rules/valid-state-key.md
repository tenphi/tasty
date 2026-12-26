# tasty/valid-state-key

Reports a state key that Tasty cannot read in full, such as `'hovered &'` or `'hovered pressed'`, an unknown pseudo-class such as `':hovr'`, a default state `_` or fallback floor `__` that is combined with other states, the `''` of Tasty 3, and an `@alias` your config does not list.

**Presets:** error in recommended and strict. **Fix:** none.

**On Tasty 3**, the default state is `''` and the fallback floor is `_`. Read [the page for Tasty 3](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/valid-state-key.md) instead.

## Why

Tasty skips the parts of a state key it cannot read, so the value applies in states you did not ask for: `'hovered pressed'` applies on every hover. Tasty warns about it only in development, and only when the component renders.

## Examples

```js
// ✅ Valid
fill: { _: '#white', hovered: '#gray.05' }
fill: { _: '#white', ':hover': '#gray.05' }
fill: { _: '#white', '@mobile': '#gray' }

// ✅ The fallback floor '__'
inset: { __: 'auto', '@(scroll-state(stuck: top))': '0 auto auto auto' }

// ✅ The fallback floor and the default state together
fill: { __: '#white', _: '#gray', hovered: '#blue' }

// ❌ Expected expression after '&' operator.
fill: { _: '#white', 'hovered &': '#gray' }

// ❌ Expected '&', '|' or '^' before 'pressed'.
fill: { _: '#white', 'hovered pressed': '#gray' }

// ❌ Missing closing ')' after ':is('.
fill: { _: '#white', ':is(.active': '#gray' }

// ❌ Unknown pseudo-class ':HOVER'. Write it as ':hover'.
fill: { _: '#white', ':HOVER': '#gray' }

// ❌ Unknown pseudo-class ':hovr'.
fill: { _: '#white', ':hovr': '#gray' }

// ❌ Unknown state alias '@mobil'. Configured aliases: @mobile.
fill: { _: '#white', '@mobil': '#gray' }

// ❌ "_" (the default state) and "__" (the fallback floor) cannot be combined with other states.
fill: { _: '#white', '_ & hovered': '#blue' }

// ❌ The state key '' is from Tasty 3. The default state is '_' now.
fill: { '': '#white', hovered: '#blue' }
```

## Valid state keys

- `_`: the default state. It applies when no other state does.
- `__`: the fallback floor. It always applies, under the other states. Use it only for a value that must survive an unknown query or selector, such as a container query without a container: [Fallback Floor](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/dsl.md#__--fallback-floor).
- A modifier: `hovered`, `pressed`, `disabled`.
- A value modifier: `theme=danger`, `size=large`, `size^=sm`, with `=`, `^=`, `$=` or `*=`.
- A pseudo-class: any standard CSS pseudo-class, such as `:hover`, `:focus-visible`, `:popover-open`, `:nth-child(2n+1)` or `:dir(rtl)`, and any vendor one, such as `:-webkit-autofill`.
- A class or an attribute: `.active`, `[aria-expanded="true"]`, `[data-mode]`.
- Combinations: `hovered & .active`, `!disabled`, `(loading | processing) & !readonly`, with `&`, `|` (or `,`), `^` and `!`.
- Advanced states: `@media(...)`, `@root(...)`, `@parent(Group, >)`, `@(...)` container queries, `@own(...)`, `@starting`, `@supports(...)`.
- Aliases: `@mobile`, `@dark` and others from `states` in `tasty.config.*` or local `@name` keys.

## Checks

The rule reads the state maps in styles objects and in JSX style props, such as `<Box fill={{ _: '#white', hovered: '#gray' }} />`. [Value validation in JSX](../../README.md#value-validation-in-jsx) says which props count as styles. A prop with the name of a style can hold another object. So the rule reads a map without a default state or a fallback floor only when it knows the styles that the component takes: a `tasty({ ... })` element of the same file.

1. **Syntax.** Operators, balanced parentheses, known pseudo-classes, and the feature of a range inside `@media(...)` and `@(...)`: `600px <= w < 900px`, `1/1 < aspect-ratio < 2/1`.
2. **Aliases.** When `states` in `tasty.config.*` lists aliases, every `@name` in a styles object must be one of them or a local alias. In a JSX style prop, the rule doesn't check it, because the component can define an alias of its own. [`tasty/no-unknown-state-alias`](no-unknown-state-alias.md) does the same with more context, in the strict preset.
3. **Default state and fallback floor.** `_` and `__` stand alone. Tasty ignores a key that combines one of them with other states, such as `_ & hovered` or `__ | loading`.
4. **Keys of Tasty 3.** There the default state was `''`, and the fallback floor `_`. `npx tastyle migrate` renames both in all your styles. The rule has no fix, because renaming a `''` changes the meaning of a `_` next to it.

## Options

None.

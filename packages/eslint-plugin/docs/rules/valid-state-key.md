# tasty/valid-state-key

Reports a state key that Tasty cannot read in full, such as `'hovered &'` or `'hovered pressed'`, an unknown pseudo-class such as `':hovr'`, a misused `_` fallback floor, and an `@alias` your config does not list.

**Presets:** error in recommended and strict. **Fix:** none.

## Why

Tasty skips the parts of a state key it cannot read, so the value applies in states you did not ask for: `'hovered pressed'` applies on every hover. Tasty warns about it only in development, and only when the component renders.

## Examples

```js
// ✅ Valid
fill: { _: '#white', hovered: '#gray.05' }
fill: { _: '#white', ':hover': '#gray.05' }
fill: { _: '#white', '@mobile': '#gray' }

// ✅ A standalone '__' fallback floor
inset: { __: 'auto', '@(scroll-state(stuck: top))': '0 auto auto auto' }

// ✅ The '__' floor and the '_' default together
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

- `''`: the default, the lowest priority among states.
- `_`: the fallback floor, standalone only.
- A modifier: `hovered`, `pressed`, `disabled`.
- A value modifier: `theme=danger`, `size=large`, `size^=sm`, with `=`, `^=`, `$=` or `*=`.
- A pseudo-class: any standard CSS pseudo-class, such as `:hover`, `:focus-visible`, `:popover-open`, `:nth-child(2n+1)` or `:dir(rtl)`, and any vendor one, such as `:-webkit-autofill`.
- A class or an attribute: `.active`, `[aria-expanded="true"]`, `[data-mode]`.
- Combinations: `hovered & .active`, `!disabled`, `(loading | processing) & !readonly`, with `&`, `|` (or `,`), `^` and `!`.
- Advanced states: `@media(...)`, `@root(...)`, `@parent(Group, >)`, `@(...)` container queries, `@own(...)`, `@starting`, `@supports(...)`.
- Aliases: `@mobile`, `@dark` and others from `states` in `tasty.config.*` or local `@name` keys.

## Checks

1. **Syntax.** Operators, balanced parentheses, known pseudo-classes, and the feature of a range inside `@media(...)` and `@(...)`: `600px <= w < 900px`, `1/1 < aspect-ratio < 2/1`.
2. **Aliases.** When `states` in `tasty.config.*` lists aliases, every `@name` must be one of them or a local alias. [`tasty/no-unknown-state-alias`](no-unknown-state-alias.md) does the same with more context, in the strict preset.
3. **Fallback floor.** `_` stands alone. Combined with other state logic (`_ & hovered`, `_ | loading`), Tasty ignores the key.

## The `_` fallback floor

A standalone `_` key is a fallback for the whole map. Its value always applies, and states with higher priority layer over it through the cascade. It covers the case where a negated `@supports(...)` or container-query default would otherwise never apply, which leaves no rule active. `_` can sit next to `''`: one is the always-on floor, the other the negated default.

Use it with a vendor pseudo-class that some browsers don't know. Such a browser drops every rule that names it, the negated `''` default too: with `{ _: '1x', ':-moz-focusring': '2x' }`, Chrome applies no value at all. With `__: '1x'` it applies `1x`.

## Options

None.

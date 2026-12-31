# tasty/valid-state-key

Reports a state key that Tasty can't read, such as `'hovered &'` or `'hovered pressed'`, a pseudo-class or a media feature that CSS doesn't have, such as `':hovr'` or `'@media(dark)'`, and the `''` of Tasty 3.

**Presets:** error in recommended and strict. **Fix:** none.

**On Tasty 3**, the default state is `''` and the fallback floor is `_`. Read [the page for Tasty 3](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/valid-state-key.md) instead.

## Why

Tasty ignores a key that it can't read, so its value never applies. It warns about it only in development, and only when the component renders. The rule reads each key with Tasty's own code and gives the same message in the editor.

## Examples

```js
// ✅ Valid
fill: { _: '#white', hovered: '#gray.05' }
fill: { _: '#white', ':hover': '#gray.05' }
fill: { _: '#white', '@mobile': '#gray' }

// ✅ The fallback floor '__'
inset: { __: 'auto', '@(scroll-state(stuck: top))': '0 top' }

// ✅ The fallback floor and the default state together
fill: { __: '#white', _: '#gray', hovered: '#blue' }

// ❌ State key "hovered &" is not valid: a state is missing at the end. Tasty ignores this key.
fill: { _: '#white', 'hovered &': '#gray' }

// ❌ State key "hovered pressed" is not valid: there is no operator before "pressed". Tasty ignores this key.
fill: { _: '#white', 'hovered pressed': '#gray' }

// ❌ State key "_ & hovered" is not valid: "_" and "__" can't be combined with other states. Tasty ignores this key.
fill: { _: '#white', '_ & hovered': '#blue' }

// ❌ State key "@root(@media(w < 600px))" is not valid: @root() can't contain "@media(w < 600px)". Write @root(…) & @media(w < 600px). Tasty ignores this key.
fill: { _: '#white', '@root(@media(w < 600px))': '#gray' }

// ❌ Unknown pseudo-class ':HOVER'. Write it as ':hover'.
fill: { _: '#white', ':HOVER': '#gray' }

// ❌ Unknown feature 'dark' in '@media(dark)'. Write 'prefers-color-scheme: dark'.
fill: { _: '#white', '@media(dark)': '#gray' }

// ❌ State key "@media(is < 600px)" is not valid: "is" is the size of a container: @(is < 40x). For the screen, write "w". Tasty ignores this key.
fill: { _: '#white', '@media(is < 600px)': '#gray' }

// ❌ The state key '' is from Tasty 3. The default state is '_' now.
fill: { '': '#white', hovered: '#blue' }
```

## Valid state keys

- `_`: the default state. It applies when no other state does.
- `__`: the fallback floor. It is under every other state, `_` included. Use it only for a value that must survive an unknown query or selector, such as a container query without a container: [Fallback Floor](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/dsl.md#__--fallback-floor).
- A modifier: `hovered`, `pressed`, `disabled`.
- A value modifier: `theme=danger`, `size=large`, `size^=sm`, with `=`, `^=`, `$=` or `*=`.
- A pseudo-class: any standard CSS pseudo-class, such as `:hover`, `:focus-visible`, `:popover-open`, `:nth-child(2n+1)` or `:dir(rtl)`, and any vendor one, such as `:-webkit-autofill`.
- A class or an attribute: `.active`, `[aria-expanded="true"]`, `[data-mode]`.
- Combinations: `hovered & .active`, `!disabled`, `(loading | processing) & !readonly`, with `&`, `|` (or `,`), `^` and `!`.
- Advanced states: `@media(...)`, `@root(...)`, `@parent(Group, >)`, `@(...)` container queries, `@own(...)`, `@starting`, `@supports(...)`.
- Aliases: `@mobile`, `@dark` and others from `states` in `tasty.config.*` or local `@name` keys.

## Checks

The rule reads the state maps in styles objects and in JSX style props, such as `<Box fill={{ _: '#white', hovered: '#gray' }} />`. [Value validation in JSX](../../README.md#value-validation-in-jsx) says which props count as styles. A prop with the name of a style can hold another object. So the rule reads a map without a default state or a fallback floor only when it knows the styles that the component takes: a `tasty({ ... })` element of the same file.

1. **Syntax.** What Tasty warns about: operators, parentheses, an empty query, a state in `@root()`, `@parent()` or `@own()` that can't be there, and `_` or `__` with other states.
2. **Names.** Tasty passes these on to CSS: a pseudo-class, a media type, and the feature in `@media(...)` or `@(...)`. With a wrong one, the browser drops the value. With a wrong feature, it drops the default value too. The rule knows the features of MDN and of the CSS drafts, and leaves `-webkit-...` and `--name` alone.
3. **Keys of Tasty 3.** There the default state was `''`, and the fallback floor `_`. `npx tastyle migrate` renames both in all your styles. The rule has no fix, because renaming a `''` changes the meaning of a `_` next to it.

[`tasty/no-unknown-state-alias`](no-unknown-state-alias.md) reports an alias that nothing defines, and [`tasty/valid-state-definition`](valid-state-definition.md) checks what an alias stands for.

## Options

None.

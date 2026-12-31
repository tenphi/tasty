# tasty/valid-state-definition

Reports a state alias with a name that Tasty doesn't take, or with a value that is not a state.

**Presets:** error in recommended and strict. **Fix:** none.

## Why

Tasty ignores each key that uses a broken alias, in every style. It ignores an alias with a reserved name too.

## Examples

```js
// ✅ Valid
configure({
  states: {
    '@mobile': '@media(w < 768px)',
    '@dark': '@root(theme=dark)',
  },
});

// ❌ State key "@mobile" is not valid: "@media()" is empty. Tasty ignores this key.
configure({ states: { '@mobile': '@media()' } });

// ❌ Unknown feature 'landscape' in '@media(landscape)'. Write 'orientation: landscape'.
configure({ states: { '@wide': '@media(landscape)' } });

// ❌ "mobile" can't be the name of a state alias. Write "@" and then letters, digits and hyphens.
configure({ states: { mobile: '@media(w < 768px)' } });

// ❌ "@layer" can't be the name of a state alias, because it is a name of CSS or Tasty. Tasty ignores the alias. Choose another name.
tasty({ styles: { '@layer': '@root(layered)' } });
```

## Checks

The rule reads the `states` of `configure()` and the `@name` keys with a string in styles objects.

1. A name is `@`, then a letter, then letters, digits and hyphens. The names of CSS at-rules and of Tasty's own states are reserved, such as `@media`, `@layer` and `@root`.
2. A value is a state, checked as [`tasty/valid-state-key`](valid-state-key.md) checks a key. It can't name its own alias, also not through another one: `'@a': '@b', '@b': '@a'`.

[`tasty/no-unknown-state-alias`](no-unknown-state-alias.md) reports a value that names an alias nothing defines.

## Options

None.

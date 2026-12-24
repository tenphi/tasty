# tasty/static-valid-selector

Reports an invalid selector in `tastyStatic(selector, styles)`: an empty string, unbalanced `()` or `[]`, or an expression such as a call.

**Presets:** error in recommended and strict. **Fix:** none.

## Why

The Babel plugin reads the selector at build time. It cannot evaluate an expression, and a broken selector produces CSS the browser drops.

## Examples

```js
// ✅ Valid
tastyStatic('body', { fill: '#dark' });
tastyStatic('.heading', { preset: 'h1' });
tastyStatic(':root', { $gap: '8px' });

// ❌ Invalid CSS selector: Selector cannot be empty
tastyStatic('', { fill: '#dark' });

// ❌ Invalid CSS selector: Unbalanced brackets in selector
tastyStatic('.card[', { fill: '#dark' });

// ❌ tastyStatic() selector must be a string literal.
tastyStatic(getSelector(), { fill: '#dark' });
```

## Checks

1. The selector is a string literal. A variable is not reported, because `tastyStatic(base, styles)` takes a static style to extend there.
2. The selector is not empty, and its `()` and `[]` are balanced. The rest of its syntax is not checked.

## Options

None.

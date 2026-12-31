# tasty/static-valid-selector

Reports an invalid selector in `tastyStatic(selector, styles)`: text that is no CSS selector, or an expression such as a call.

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

// ❌ Invalid CSS selector: Expected a closing square bracket.
tastyStatic('.card[', { fill: '#dark' });

// ❌ Invalid CSS selector: '.card{' is not a valid name
tastyStatic('.card{', { fill: '#dark' });

// ❌ Invalid CSS selector: A selector next to a comma is empty
tastyStatic('.card, ', { fill: '#dark' });

// ❌ tastyStatic() selector must be a string literal.
tastyStatic(getSelector(), { fill: '#dark' });
```

## Checks

1. The selector is a string literal. A variable is not reported, because `tastyStatic(base, styles)` takes a static style to extend there.
2. The selector is not empty, and neither is an item of its list.
3. Its brackets and quotes are closed. A bracket in a string, such as `[title="("]`, is text.
4. The names of elements, classes, ids and pseudo-classes are valid in CSS, and there is something on both sides of `>`, `+` and `~`.
5. A value of an attribute that starts with a digit has quotes: `[data-level="1"]`, not `[data-level=1]`.

What a pseudo-class takes, such as the selectors in `:is(…)`, is checked only for its brackets. The rule doesn't know if a pseudo-class or an attribute exists.

## Options

None.

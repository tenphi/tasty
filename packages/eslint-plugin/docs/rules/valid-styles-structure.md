# tasty/valid-styles-structure

Reports a styles object with the wrong shape: state keys at the top level, at-rule keys whose value is not the object they need, keyframes steps and `@property` names that Tasty ignores, an object at an `@` key Tasty doesn't know, and a `recipe` that is a number, an array or an object.

**Presets:** error in recommended and strict. **Fix:** none.

**On Tasty 3**, state maps have other keys. Read [the page for Tasty 3](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/valid-styles-structure.md) instead.

## Why

State maps go inside property values. Tasty ignores a state key at the top of a styles object, such as `'hovered & pressed': { fill: '#gray' }`, a misspelled at-rule key, such as `'@fontFace'`, a keyframes step written as a CSS string, and a `@property` name without `$` or `#`. It warns about them only during development, and about `_: { … }` never: that is a property name for CSS.

## Examples

```js
// ❌ The state '_' cannot be at the top level of the styles.
// ❌ Style key "[open]" is a selector, so Tasty ignores it. Write the state in a value: fill: { '[open]': … }.
// ❌ Style key "hovered & pressed" is a state, so Tasty ignores it. Write the state in a value: fill: { 'hovered & pressed': … }.
tastyStatic({
  _: { fill: '#white' },
  __: { fill: '#white' }, // the '__' fallback floor goes inside a property too
  '[open]': { fill: '#gray' },
  'hovered & pressed': { fill: '#gray' },
});

// ✅ A state map inside the property
tastyStatic({
  fill: {
    _: '#white',
    '[open]': '#gray',
    'hovered & pressed': '#gray',
  },
});

// ❌ Style key "@fontFace" can't have styles, so Tasty ignores it. Write '@font-face': { name: … }.
tasty({ styles: { '@fontFace': { Inter: { src: 'url(/inter.woff2)' } } } });

// ✅ The name of the CSS at-rule
tasty({ styles: { '@font-face': { Inter: { src: 'url(/inter.woff2)' } } } });

// ❌ Tasty ignores the keyframes step 'from', because it is a CSS string. Write a styles object, such as { opacity: 0.4 }.
// ❌ Tasty ignores the property name '--angle'. Write '$name' to register --name, or '#name' to register the color --name-color.
tasty({
  styles: {
    '@keyframes': { fade: { from: 'opacity: 0', to: { opacity: 1 } } },
    '@property': { '--angle': { syntax: '<angle>', initialValue: '0deg' } },
  },
});

// ✅ A styles object for each step, and the token that names the property
tasty({
  styles: {
    '@keyframes': { fade: { from: { opacity: 0 }, to: { opacity: 1 } } },
    '@property': { $angle: { syntax: '<angle>', initialValue: '0deg' } },
  },
});
```

## Checks

1. Top-level keys are properties, sub-elements or special keys, not state keys: `_`, `__`, `[open]`, `!hovered`, `theme=danger`, `hovered & pressed`, `@media(w < 600px)`. [`tasty/no-nested-selector`](no-nested-selector.md) reports a selector, such as `:hover`, `.active` or `> a`. A name such as `hovered: { … }` can also be a misspelled property, so [`tasty/known-property`](known-property.md#a-name-with-styles-in-it) reports it.
2. `@keyframes` is an object of `{ name: { step: styles } }`. A step is a styles object, not a CSS string.
3. `@property` is an object of `{ '$name': { syntax, inherits, initialValue } }`. `$name` registers `--name`, and `#name` registers the color `--name-color`.
4. `@font-face` is an object of `{ familyName: descriptors | descriptors[] }`.
5. `@counter-style` is an object of `{ name: descriptors }`.
6. `@function` is an object of `{ '$$name': { args, result } }`.
7. `recipe` is a string, not a number, an array or an object. A variable may hold the string and is left alone.
8. Any other `@` key has no object. It names a state for this component, and its value is a string: `'@mobile': '@media(w < 600px)'`.

The steps and the names in `configure({ keyframes, properties })` are checked too, and the steps given to `useKeyframes()` and `keyframes()`.

An at-rule value is reported only when it is surely not an object: a literal, a template or an array. A variable such as `'@font-face': fontFaceMap` may hold the object and is left alone. In the same way, an object at another `@` key is reported when it is written in place, not when a variable holds it.

## Options

None.

# tasty/valid-styles-structure

Reports a styles object with the wrong shape: state keys at the top level, at-rule keys whose value is not the object they need, keyframes steps and `@property` names that Tasty ignores, an object at an `@` key Tasty doesn't know, and a `recipe` that is an array or an object.

**Presets:** error in recommended and strict. **Fix:** none.

## Why

State maps go inside property values. A state key at the top of a styles object, such as `':hover': { fill: '#gray' }`, is read as a property name and renders nothing. Tasty ignores a misspelled at-rule key such as `'@fontFace'` without a warning, so the font never loads. It warns about a keyframes step written as a CSS string, and about a `@property` name without `$` or `#`, only during development.

## Examples

```js
// ❌ State key '_' at top level is not valid. State maps belong inside property values.
tastyStatic({
  _: { fill: '#white' },
  __: { fill: '#white' }, // the '__' fallback floor goes inside a property too
  ':hover': { fill: '#gray' },
});

// ✅ A state map inside the property
tastyStatic({
  fill: {
    _: '#white',
    ':hover': '#gray',
  },
});

// ❌ Tasty ignores '@fontFace' with an object.
tasty({ styles: { '@fontFace': { Inter: { src: 'url(/inter.woff2)' } } } });

// ✅ The name of the CSS at-rule
tasty({ styles: { '@font-face': { Inter: { src: 'url(/inter.woff2)' } } } });

// ❌ Tasty ignores the keyframes step 'from' and the property name '--angle'.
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

1. Top-level keys are properties, sub-elements or special keys, not state keys: `_`, `__`, `:hover`, `.active`, `[open]`. A modifier such as `hovered: { … }` reads like a property name, so it is not reported.
2. `@keyframes` is an object of `{ name: { step: styles } }`. A step is a styles object, not a CSS string.
3. `@property` is an object of `{ '$name': { syntax, inherits, initialValue } }`. `$name` registers `--name`, and `#name` registers the color `--name-color`.
4. `@font-face` is an object of `{ familyName: descriptors | descriptors[] }`.
5. `@counter-style` is an object of `{ name: descriptors }`.
6. `@function` is an object of `{ '$$name': { args, result } }`.
7. `recipe` is a string, not an array or an object.
8. Any other `@` key has no object. It names a state for this component, and its value is a string: `'@mobile': '@media(w < 600px)'`.

The steps and the names in `configure({ keyframes, properties })` are checked too, and the steps given to `useKeyframes()` and `keyframes()`.

An at-rule value is reported only when it is surely not an object: a literal, a template or an array. A variable such as `'@font-face': fontFaceMap` may hold the object and is left alone. In the same way, an object at another `@` key is reported when it is written in place, not when a variable holds it.

## Options

None.

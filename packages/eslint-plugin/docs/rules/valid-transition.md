# tasty/valid-transition

Reports a `transition` that CSS cannot read, a name that is neither a style of Tasty nor a CSS property, and a CSS name that has a semantic equivalent.

**Presets:** warning in recommended and strict. **Fix:** editor suggestions.

## Why

Tasty expands the names of its styles (`fill`, `radius`, `gridColumns`, …) and the groups `theme` and `text` into the CSS properties they cover. Any other name goes to CSS as the name of a property, so a typo animates nothing.

## Examples

```js
// ✅ Valid
transition: 'fill 0.2s'
transition: 'theme 0.3s ease'
transition: 'max-height 0.2s'
transition: 'maxHeight 0.2s'
transition: 'svgFill 0.2s'
transition: '$$my-prop 0.2s'

// ❌ Unknown transition name 'colour'
transition: 'colour 0.2s'

// ❌ transition="0.2s ease-in": it needs the name of a style or a property
transition: '0.2s ease-in'

// ❌ transition="fill 0.2s radius 0.2s": a transition has one name, one easing and two times
transition: 'fill 0.2s radius 0.2s'

// ❌ 'background-color' has a Tasty semantic equivalent. Suggestion: 'fill'
transition: 'background-color 0.2s'
```

## Checks

A transition value is a comma-separated list. Each entry has a name and, if needed, a duration, an easing and a delay. They can stand in any order, as in CSS: the first time is the duration, and the second is the delay.

1. An entry must have one name, at most one easing and at most two times. Tasty warns about the rest, and so does this rule.
2. The name must be a style of Tasty (`fill`, `svgFill`), a group (`theme` or `text`), a CSS property (`max-height` or `maxHeight`), a property of one browser (`-webkit-mask`), or a `$$name` custom property reference.
3. A CSS property with a semantic equivalent (`background-color`, `box-shadow`) gets a suggestion to use the semantic name.

The [`transition` style](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/styles.md#transition) lists what each name stands for.

Durations are checked by [`tasty/no-raw-transition-duration`](no-raw-transition-duration.md).

## Options

None.

# tasty/valid-preset

Reports a `preset` name your config does not list, a preset modifier Tasty does not know, and a modifier without a slash.

**Presets:** error in recommended and strict. **Fix:** editor suggestions.

## Why

An unknown preset name renders the `default` preset, or the inherited font when there is none, and nothing reports it at runtime. Tasty ignores the words after the name that are not modifiers after a slash: `'h1 strong'` renders `h1` without the bold weight.

## Examples

```js
// ✅ Valid, when tasty.config lists 'h1' and 't2' in presets
preset: 'h1'
preset: 'h1 / strong'
preset: 't2 / italic'

// ❌ Unknown preset 'heading1'
preset: 'heading1'

// ❌ preset="h1 / heavy": this style takes one name, then a slash and its modifiers, such as "h1 / strong italic".
preset: 'h1 / heavy'
preset: 'h1 strong'

// ❌ preset="h1/strong": write spaces around the slash, such as "h1 / strong".
preset: 'h1/strong'
```

## Checks

1. **Name.** When `presets` in `tasty.config.*` lists names, the first word of the value must be one of them.
2. **Modifiers.** Words after a `/` must be `strong`, `bold`, `italic`, `icon`, `tight` or `normal` (`line-height: normal`).
3. **Slash.** A value is one name, and then all modifiers after one slash with spaces around it. A value that says something else is reported, with a suggestion to write the slash where it is clear. It is not an autofix, because it changes how the text looks.

A component can have a `preset` prop of its own, so in JSX the words are checked only when one of them is a modifier, or `presets` lists the name.

A value made only of modifiers, such as `preset: 'normal'` or `preset: 'bold italic'`, is the modifier-only shorthand: its words are not checked against `presets`. CSS-wide keywords (`inherit`, `initial`, …), `preset: true` and a state with `'@inherit'` are always valid. Without `presets` in the config, only the modifiers and the slash are checked.

## Options

None.

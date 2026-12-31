# tasty/valid-custom-unit

Reports a number with a unit that is neither a Tasty unit, a CSS unit, nor a unit from your config, such as `2z`.

**Presets:** error in recommended and strict. **Fix:** none.

## Why

Tasty expands its own units (`2x` becomes `16px`, or what your `units` make of it) and passes CSS units through. A unit it does not know reaches the browser as is, and the browser drops the declaration.

A name that starts with a digit reads as such a number too: `$size: '2XL'` sets `2xl`. Quote it, as in `$size: '"2XL"'`. In `preset`, which takes names, `2XL` needs no quotes.

## Examples

```js
// ✅ Valid
padding: '2x'
radius: '1r'
border: '1bw'

// ❌ Unknown unit 'z' in '2z'
padding: '2z'

// ✅ Valid when tasty.config lists 'cols' in units
width: '3cols'
```

## Known units

A unit works in any letter case: `10PX` is `10px`.

- **Tasty's units:** `x`, `r`, `cr`, `bw`, `ow`, `sf`.
- **CSS units:** `px`, `cm`, `mm`, `Q`, `in`, `pt`, `pc`, `%`, `fr`, the font units (`em`, `rem`, `ch`, `ex`, `cap`, `ic`, `rch`, `rex`, `rcap`, `ric`, `lh`, `rlh`), the viewport units (`vw`, `vh`, `vi`, `vb`, `vmin`, `vmax`) and their small, large and dynamic forms (`svw`, `lvh`, `dvmin`, …), the container units (`cqw`, `cqh`, `cqi`, `cqb`, `cqmin`, `cqmax`), `deg`, `rad`, `turn`, `grad`, `s`, `ms`, `dpi`, `dpcm` and `dppx`.
- **Your units:** the `units` list in `tasty.config.*`. `units: false` turns the check off.

## Options

None.

# The parser of style values

## 1. Overview & Scope

The Style Parser converts an arbitrary CSS-like value string into:

- **output** — a rewritten string that can be dropped into a style declaration, and
- **groups** — structured metadata (`StyleDetails[]`) for each top-level comma-separated segment.

**Supported features:**

- Color tokens and all CSS Color 5 functions.
- Custom units and auto-calc syntax (`2x`, `-.5r`, `(100% - 2r)` …).
- User-defined functions supplied via `functions`.
- Custom properties with `$` syntax.
- Classification into values, colors, and modifiers.
- Whitespace compression.
- Bounded, configurable LRU cache.

The parser operates in a single pass and never throws on malformed input.

**Style System Integration:**

When defining custom color tokens (e.g., `#local-placeholder: '(#primary, #fallback)'`), the style system generates a single color variable:
- `--local-placeholder-color: var(--primary-color, var(--fallback-color))`

This applies to all color fallback syntaxes, including nested fallbacks and literal values.

A color is emitted exactly as authored — a hex literal, a native color function,
a bare CSS color name, a `color-mix()`, a `light-dark()`. Nothing is rewritten
into a color space; the opacity suffix works on any of them by reference, see §6.

---

## 2. Public API

### Types

```ts
type StyleDetails = {
  input:  string;   // the group as written
  output: string;   // processed subgroup string
  mods:   string[]; // recognized modifiers
  values: string[]; // recognized numeric / functional / keyword values
  colors: string[]; // recognized colors
  all:    string[]; // colors ∪ values ∪ mods, in source order
  parts:  StyleDetailsPart[]; // the same, except `input`, for each part between spaced slashes (`a / b`)
};

type ProcessedStyle = {
  output: string;        // group outputs joined with ", "
  groups: StyleDetails[] // one per top-level comma
};
```

### Options

```ts
type UnitHandler = (scalar: number) => string;

interface ParserOptions {
  functions?: Record<
    string,
    (parsedArgs: StyleDetails[]) => string
  >;
  units?: Record<string, string | UnitHandler>;
  cacheSize?: number;           // default = 1000
}
```

### Class

```ts
class StyleParser {
  constructor(opts?: ParserOptions);

  /** Parse a style string. */
  process(src: string): ProcessedStyle;

  /** Replace the entire functions table. */
  setFunctions(functions: Required<ParserOptions>['functions']): void;

  /** Replace the entire units table. */
  setUnits(units: Required<ParserOptions>['units']): void;

  /** Patch any subset of options (including cacheSize). */
  updateOptions(patch: Partial<ParserOptions>): void;
}
```

Each `StyleParser` instance maintains its own caches, see §8.

---

## 3. Core Concepts

| Term              | Meaning                                                                 |
|-------------------|-------------------------------------------------------------------------|
| token             | A contiguous chunk of input that is meaningful outside parentheses, URLs, and comments. |
| group             | A sequence of tokens delimited by a top-level comma (depth 0).          |
| value             | Magnitude/keyword/function that is not a color.                         |
| color             | A hash color token, a recognized color function call, a color keyword (a CSS named or system color, `transparent`, `currentcolor`), or a `var()` whose fallback is a single color. |
| modifier          | Anything else (e.g., thin, right).                                      |
| auto-calc group   | Parentheses not immediately preceded by an identifier or `url(`; rewritten to `calc( … )`. |

---

## 4. Parsing Pipeline

1. **Pre-scan normalization**
   - Strip CSS comments `/* … */`, except in strings and `url()` addresses.
   - Lower-case what can't be a name: functions, units, hex colors (see §10).
2. **Single-pass state machine**
   - Track depth (parentheses and brackets) and `inQuote`. A character after a `\` is a letter.
   - A replace token is scanned in its place: its spaces, commas and slashes end parts and groups as if its text stood there. Inside its own text the name is broken (dev warning).
   - At depth 0 & outside quotes/url:
     - `,` → flush current token & end group.
     - Whitespace → flush token, collapse spaces.
     - `/` with whitespace around it → end part. Any other slash stays in its token.
3. **Token flush** → classify (see §5) → append to current `StyleDetails`.
4. **Post-group** → build `StyleDetails.output` (join processed tokens with single spaces).
5. **Post-file** → join group outputs with `, ` → build `ProcessedStyle.output`.

---

## 5. Token-Classification Rules

| Order | Rule                                                                                       | Bucket   |
|-------|--------------------------------------------------------------------------------------------|----------|
| –     | Open end – a token is dropped (dev warning) when the browser would read the CSS after it as a part of the value: a quote, `(`, `[` or `/*` that nothing closes, a quote that is not closed on its line, a `\` with nothing or a line break after it, and an address that needs quotes (`url(it's.png)`). The same for `url(` written with an escape, and for more than 100 open parentheses. | –        |
| –     | End of the rule – a token with a `{`, or with a `;` or `}` outside parentheses and quotes (`2x;`), is broken (dev warning). The `;` between the branches of `if()` stays: `if(media(print): 2x; else: 1x)`. | –        |
| 0     | Double prefix (literal name) – `$$ident` → `--ident`; `##ident` → `--ident-color`. Function call form: `$$ident(args)` → `--ident(<processed args>)` (custom `@function` invocation; args parsed recursively). `##ident(args)` is broken (dev warning). **`@function` polyfill:** when a compiled closure is registered for `--ident` (via `configure({ polyfills: { functions: true } })`), the call is inlined into plain CSS instead of emitting `--ident(...)`; a recursion-cycle bail leaves the call untouched. | value    |
| 0a    | Compound color – `#a+#b.N(+#c.N…)`: every `+`-separated operand is a hash token, with an optional opacity suffix. Matched before `#current` and replace-token lookup; each operand then goes through them (and the rules below) on its own. Operands are folded left to right into `color-mix(in srgb, <layer> N%, <below>)`. A layer that is visibly transparent (`transparent`, a `0%` fade, a zero alpha) or at `.0` is skipped, a layer over a transparent base is its fade, and a layer without a suffix replaces what is below it (dev warning). A token that joins anything else (`#a+1x`, `rgb(…)+#b.04`: a `#` token with a `+`, or a `+#` outside parentheses, strings and escapes) is dropped (dev warning). | color    |
| 1     | URL – `url(` opens `inUrl`; everything to its `)` is a single token.                       | value    |
| 2     | Custom property – `$ident` → `var(--ident)`; `($ident,fallback)` → `var(--ident, <processed fallback>)`. A name has letters, digits, `-`, `_` and characters outside ASCII, and doesn't start with `-`. An ident ending in `-color` is filed under both buckets (see note below). | value / color+value |
| 3     | Hash token – `#xxxxxx` if valid hex → `var(--xxxxxx-color, #xxxxxx)`; otherwise `var(--name-color)`. A name has letters, digits, `-`, `_`, characters outside ASCII and CSS escapes. Any other `#` token (`#`, `#a/50`, `#a#b.25`, `#a.5%`) is dropped (dev warning). | color    |
| 3a    | Stray sign – any other token with a `$` outside parentheses and quotes (`-$gap`, `$gap/2`, `$x.5`, `$fn(1x)`) is broken (dev warning). | –        |
| 4     | Color function – name in list §12.2 followed by `(` (balanced). `light-dark()` is a color only when its arguments hold one, otherwise a value. | color / value |
| 5     | User / other function – `ident(` not in color list; parse args recursively, hand off to `functions[name]` if provided; else rebuild with processed args. The `x` in `image-set()` is a resolution there, so `2x` stays. A `var()` whose fallback is a single color (`var(--accent, Highlight)`) is a color. | value / color |
| 6     | Color fallback – `(#name, fallback)` → `var(--name-color, <processed fallback>)`. Supports unlimited nesting. Fallback can be another color token, nested color fallback, hex literal, or CSS color function. | color    |
| 7     | Custom property fallback – `($ident, fallback)` → `var(--ident, <processed fallback>)`. If the ident ends with `-color` it is filed under **both** buckets (see §5 note), otherwise value. | color+value/value |
| 8     | Auto-calc group – parentheses not preceded by identifier. See §6. One with a color in it (`(#a.5, #b)`, `(#a)`), or a fallback with something after it (`(#a, #b).5`), is dropped (dev warning): `calc()` takes no color. A reference with no `#name` in it, such as `$name-color`, is not a color here: it can hold a number. | value    |
| 9     | Number, with or without a unit – the number of §12.3, then `([a-z][a-z0-9]*)?`. A custom unit is replaced (see §6), any other is kept. | value    |
| 10    | Value keyword – name in list §12.1, or a word with a vendor prefix (`-webkit-fill-available`). | value    |
| 10b   | Color keyword – `transparent`, `currentcolor`, a CSS named color (`rebeccapurple`), or a non-deprecated system color (`canvas`, `highlight`, …), or `-webkit-focus-ring-color`. | color    |
| 11    | Fallback                                                                                   | modifier |

Each processed string is inserted into its bucket and into `all` in source order.
A word (rules 10, 10b, 11) matches in any case. Its bucket gets it in lower case,
and `all` and the output get it as written, because it can also be a name. The
CSS-wide keywords can't, so they are always lower case.

A **dropped** token is in no bucket and not in the output. It empties its group,
which then has only its `input`, when the group is left without a value and a
color: `margin: '#a/50 left'` must not become the default margin. A `1bw #a/50`
keeps its width. A **broken** token always empties its group, because the rest
means something else without it: `1x -$gap` is not `1x`. A function or a pair of
parentheses with an emptied group inside is broken too.

When a group is emptied, the output of the whole value is empty, and a style that
prints it gives no declaration. A style that reads groups skips the empty one.

A custom-property reference is untyped — the parser cannot know whether
`var(--brand)` holds a length or a color, and a `-color` suffix is a naming
convention, not a type. A reference whose name ends with `-color` is therefore
filed under **both** `colors` and `values` (`Bucket.ColorValue`), appearing once in
`all`. A color slot can read it, and so can a handler reading `values`:
`padding: '$brand-color'` is `padding: var(--brand-color)`. Handlers that fill several slots from one
group (`border`, `outline`) must place such a reference once, not in both slots.

---

## 6. Replacement Rules

| Situation                | Replacement                                                                                  |
|--------------------------|---------------------------------------------------------------------------------------------|
| Custom unit (`2x`, `.75r`, `-3cr`) | `units[unit]`: • a length such as `8px` → the product (`2x` → `16px`) • another string → the replacement for `1x`, and `calc(n * replacement)` for any other number, `0x` included • a function → what it returns for the number.<br>What a unit stands for is parsed too, so it can use tokens and other units: `$gap`, `(1x + 2px)`. There, its own name is the unit of CSS. |
| Replace token (`$pad`, `#brand`) | The parts of its text, each one classified as if it stood in the value: `$pad: '1x 2x'` → two values. The text of a `#name` is a color, so an untyped reference in it goes into both buckets (`Bucket.ColorValue`). With an opacity suffix, see below. |
| Auto-calc parentheses    | Applies anywhere, nesting allowed.<br>Trigger = `(` whose previous non-space char is not `[a-z0-9_-]` and not `l` in `url(`.<br>Algorithm:<br>1. Strip outer parens.<br>2. Recursively parse inner text (so `2r`, `#fff`, nested auto-calc, etc., all expand).<br>3. Wrap in `calc( … )`. |
| Color fallback           | `(#name, fallback)` → `var(--name-color, <processed fallback>)`<br>Fallback is recursively processed, supporting unlimited nesting: `(#a, (#b, #c))` → `var(--a-color, var(--b-color, var(--c-color)))`. |
| Custom property          | `$ident` → `var(--ident)` \| `($ident,fallback)` → `var(--ident, <processed fallback>)`<br>If ident ends with `-color`, filed under both the color and value buckets. |
| Hash colors              | As in §5-3.                                                                                 |
| Opacity suffix           | `#name.5` → `color-mix(in oklab, var(--name-color) 50%, transparent)`. The percentage is derived by shifting the decimal point (`.05` → `5%`, `.0` → `0%`), not by multiplying, and `.$prop` → `calc(var(--prop) * 100%)`, so the property must hold a unitless number — a mix percentage cannot be a `<number>`.<br>Alpha applies to the color as a whole, so a token may hold any `<color>` — including one with no channels to decompose and one Tasty never defined.<br>The mix is premultiplied, so it **composes** with any alpha the color already carries: a token holding `rgb(255 0 0 / .8)` faded to `.5` is alpha `.4`.<br>The space is always `oklab` — it is unbounded, so a wide-gamut color is not clamped, and rectangular, so there is no hue to interpolate. `color-mix()` is Baseline widely available; relative color syntax is not. |
| Transparent aliases      | The default replace token `#clear` → `transparent`, without a CSS variable or `@property` registration. Numeric and custom-property opacity suffixes are ignored (`#clear.5`, `#clear.$opacity` → `transparent`). User-defined replace tokens resolving to `transparent` behave the same way. Explicit replacements can override `#clear`; configuration resets restore the default. |
| Opacity on `#current`    | `#current.5` → `color-mix(in oklab, currentcolor 50%, transparent)`, faded like any token. It **composes** with any alpha an ancestor already applied — `currentcolor` is inherited, so `.4` means "40% of what reaches me" and a nested `.18` under it lands at `.072`. |
| Opacity on a replace token | The suffix goes to the color that the token holds. Another token name (`#a: '#b'`) takes it as its own. A color function is faded in place, since its channels are right there: a channel function takes the alpha after a slash (`#brand: 'hsl(220 90% 50%)'` → `#brand.5` → `hsl(220 90% 50% / .5)`), and that replaces an alpha it has, after a slash or as the last value between commas (`rgb(0, 0, 0, .5)`, `rgb(var(--rgb), .5)`). Everything else is faded as a whole: a derived function (`#brand: 'light-dark(#a, #b)'` → `color-mix(in oklab, light-dark(…) 50%, transparent)`), a fade, a compound, a keyword or a reference, also one of any name (`var(--brand)`): what a `#name` holds is a color. Anything else is dropped (dev warning). See §12.2. |
| Color functions          | Arguments are parsed, inner colors re-expanded; function name retained.                     |
| User functions           | If `functions[name]` exists → call with parsed arg-`StyleDetails[]`, use return string. The function gets groups of its own, so changing them doesn't reach the cache.<br>Else rebuild `ident(<processed args>)`. |

---

## 7. Grouping & ProcessedStyle Construction

- Group output = processed tokens joined by single spaces (redundant whitespace removed).
- File output = group outputs concatenated with `, ` (exactly one comma + space).
- Each bucket keeps original token order.

---

## 8. Cache Behavior

- Bounded LRU, keyed by the exact source string. What is in parentheses is read in another way, so it has an LRU of its own.
- Capacity of each = `options.cacheSize ?? 1000`.
- On hit, return the same `ProcessedStyle` object (no deep copy).
- The arguments of a user function don't come from the cache, and don't go into it.

---

## 9. Error Handling & Best-Effort Strategy

- Parser never throws, and ends soon: a value can be any text, because it can come from a user of the app.
- On premature EOF → the token is dropped, see §5. A `)` that closes nothing stays in its token, a raw modifier.
- Invalid unit number → leave token untouched, classify as modifier.
- A token with a `$` that isn't a `$name`, such as `$a$b` → broken, see §5.

---

## 10. Normalization Rules

- Strings, addresses in `url()` and words keep their case: CSS compares them with
  it, or the property decides (`gridArea: 'Header'`, `position: 'Absolute'`).
- Function names, units and hex literals fold (`2X`, `CALC()`, `#FF0000`), and so
  do the names that custom functions and units are registered under.
- The body of a DSL identifier (`$name`, `$$name`, `#name`, `##name`) names a
  case-sensitive CSS custom property and keeps its inner case: `$myVar` →
  `var(--myVar)`. Its first character always folds — a leading capital is not a
  supported name, so `$Foo` → `var(--foo)`. A name that starts with a digit reads
  as a number with a unit (`preset: '2XL'`), so its first word folds. Every place
  that derives a CSS name from an identifier applies the same rule
  (`normalizeDslName`), so a token definition and a reference to it agree. A name
  in CSS form (`var(--MyVar)`) is kept exactly as written.
- Predefined-token *lookup* stays case-insensitive: `configure({ replaceTokens: {
  $CardPadding: '4x' } })` is matched by `$cardpadding`. Only the name a reference
  *emits* preserves case.
- Outside parentheses/url, contiguous whitespace collapses to a single space.
- Leading & trailing spaces of the whole input are trimmed.

---

## 11. Performance Constraints

- Strict single-pass (O(n)) outer scan; recursion only for function/auto-calc substrings.
- No AST; minimal allocations.
- All regexes pre-compiled.

---

## 12. Definitive Lists

### 12.1 Value-keyword list

```
auto max-content min-content fit-content stretch
initial inherit unset revert revert-layer revert-rule
```

### 12.2 Recognized color functions

Channel functions — the arguments *are* the color, so an opacity suffix on a
*predefined token* holding one of these literally is appended after a slash:

```
rgb rgba hsl hsla hwb lab lch oklab oklch color device-cmyk gray
```

Derived functions — they build a color out of other colors and take no alpha
channel, so such a token is faded as a whole with `color-mix()` instead:

```
color-mix color-contrast contrast-color light-dark
```

(case-insensitive)

`light-dark()` is *polymorphic*: CSS lets it pick between values of any type, so
it is filed as a color only when its arguments hold one — `light-dark(#dark,
#light)` is a color, `light-dark(1x, 2x)` is a value.

### 12.3 CSS number

```
^[+-]?(\d*\.)?\d+(e[+-]?\d+)?$
```

An `e` with no digits after it starts a unit: `1em`.

---

## 13. Edge-Case Playbook

With `x: 'var(--gap)'` in `units`:

| Case                           | Expected outcome                                                                 |
|--------------------------------|----------------------------------------------------------------------------------|
| `url("img,with,comma.png")`    | Single value token; comma doesn't split.                                         |
| `sum(min(1x,2x),(1px + 5%))`   | Inner `(1px + 5%)` → `calc(1px + 5%)`. Spaces around `+` are the author's.       |
| `.75x`                         | `calc(0.75 * var(--gap))` value.                                                |
| `1bw top #purple, 1ow right #dark-05` | Two groups; colors processed; positions as modifiers.                  |
| Comments `/*…*/2x`             | `calc(2 * var(--gap))`.                                                         |
| `#+not-hash`, `white+#b.04`    | Dropped, with a dev warning: a `+` token that is not a compound color.          |
| `($custom-gap, 1x)`           | `var(--custom-gap, var(--gap))` (custom property fallback syntax).             |
| `($placeholder-color, $dark-04-color)` | `var(--placeholder-color, var(--dark-04-color))` (color bucket).      |
| `(#placeholder, #dark-04)`    | `var(--placeholder-color, var(--dark-04-color))` (color fallback syntax).      |
| `(#primary, (#secondary, #tertiary))` | `var(--primary-color, var(--secondary-color, var(--tertiary-color)))` (nested fallbacks). |
| `(#theme, #fff)`              | `var(--theme-color, var(--fff-color, #fff))` (fallback with hex literal).      |
| `(#bg, rgb(255 0 0))`         | `var(--bg-color, rgb(255 0 0))` (fallback with CSS function).                  |
| `color-mix(in oklab, #a 50%, #b)` | Color; tokens inside are expanded.                                        |
| `light-dark(#dark, #light)`   | Color (arguments hold colors).                                                 |
| `light-dark(1x, 2x)`          | Value (arguments hold lengths).                                                |
| `oklch(from #a l c h / 50%)`  | Color; relative color syntax with the origin token expanded.                    |
| `#a.5`                        | `color-mix(in oklab, var(--a-color) 50%, transparent)`.                        |
| `#a.$fade`                    | `color-mix(in oklab, var(--a-color) calc(var(--fade) * 100%), transparent)`.   |
| `#a+#b.04`                    | `color-mix(in srgb, var(--b-color) 4%, var(--a-color))`.                       |
| `#a+#b.1+#c.04`               | `color-mix(in srgb, var(--c-color) 4%, color-mix(in srgb, var(--b-color) 10%, var(--a-color)))`. |
| `#a+#b`                       | `var(--b-color)`, with a dev warning: an opaque layer covers what is below it. |
| `(#a.5, #b)`, `(#a, #b).5`    | Dropped, with a dev warning: not a fallback, and no `calc()`.                  |
| `$2xl`, `($2xl, 1x)`          | `var(--2xl)`, `var(--2xl, var(--gap))`: a name can start with a digit.          |
| `-$gap`, `calc($gap/2)`       | Broken, with a dev warning: the value gives no CSS.                            |
| Excess spaces/newlines         | Collapsed in output.                                                            |
| `1e3x`                         | `calc(1000 * var(--gap))`: JavaScript writes a small number as `5.5e-17`.       |
| Unicode identifiers            | Names after `$` and `#`, modifiers as words.                                    |

---

## 14. Non-Goals

- Full CSS selector/at-rule parsing.
- Constant-folding math inside `calc()`.
- Generating an AST.

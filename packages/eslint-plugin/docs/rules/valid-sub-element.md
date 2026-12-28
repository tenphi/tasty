# tasty/valid-sub-element

Use PascalCase names in `elements` and sub-element style keys. Values are style
objects, `false` or `null`. A `$` selector must be one that Tasty can read, and target a descendant or pseudo-element.

**Presets:** error in recommended and strict. **Fix:** none.

**On Tasty 3**, state maps have other keys. Read [the page for Tasty 3](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/valid-sub-element.md) instead.

Declared names start with an uppercase letter and contain only letters and digits
(`ControlGroup2`). Selectors can reference existing markup with other names.
`false` and `null` remove earlier sub-element styles in `mergeStyles` or a `styles` prop.

A CSS property with a vendor prefix is not a sub-element, so write it as in CSS: `'-webkit-background-clip': 'text'`, not `WebkitBackgroundClip: 'text'`.

For a nested sub-element, `&` attaches to the containing sub-element's selector
rather than the component root. A nested `Heading: { $: '&:is(h1)' }` inside
`Outer` therefore styles `Outer` itself. Put that condition in `Outer`'s property
state maps using `@own(:is(h1))`, or select a descendant heading instead.

## Reported

```js
const Heading = tasty({
  styles: {
    Level1: { $: '&:is(h1)', preset: 'h1' },
    Level2: { $: '&:is(h2)', preset: 'h2' },
  },
});
```

A `$` that Tasty can't read is reported with Tasty's own words. The sub-element has no
styles then:

```js
// ❌ Selector affix "::before" has no element before it. Write "&::before" for the element itself, "@::before" for this sub-element, or "*::before" for every descendant.
Before: { $: '::before', content: '""' }

// ❌ Selector affix "&Body>" needs a space or a combinator before "Body".
Label: { $: '&Body>', preset: 'h3' }
```

`&:is(h1)` attaches directly to the root selector. It selects a root `h1`,
rather than an element named `Level1`. The same issue applies to root compounds
such as `&.active` or `&[data-level="1"]`. Each `$` value gets one error, even
when several branches select the root. A root-targeting branch is also reported
in a list that contains valid pseudo-element or descendant selectors.

## Style the root with a property state map

If the component itself can be a heading, put the condition in the root's
property state map. Preset names below assume corresponding configured presets.

```js
const Heading = tasty({
  styles: {
    preset: {
      _: 'body',
      ':is(h1)': 'h1',
      ':is(h2)': 'h2',
      ':is(h3)': 'h3',
      ':is(h4)': 'h4',
      ':is(h5)': 'h5',
      ':is(h6)': 'h6',
    },
  },
});
```

Choose the preset of the default state `_` according to the component's contract.

## Select descendant headings with an affix

If the headings are inside the component, use a descendant selector:

```js
const Content = tasty({
  styles: {
    Level1: { $: 'h1', preset: 'h1' },
    Level2: { $: 'h2', preset: 'h2' },
  },
});
```

The `h1` affix selects descendant `h1` tags. Omitting `$` selects
`[data-element="Level1"]` instead. Combinators and `@` placeholders remain
supported, for example `$: '>h1'` and `$: '>@'`.

Root pseudo-elements remain valid:

```js
Before: { $: '&::before', content: '""' }
```

The legacy pseudo-element spellings `:before`, `:after`, `:first-line`, and
`:first-letter` are also supported. The separate `no-state-in-selector` rule
may warn about conditions such as `&:hover::before`; those conditions belong
in property state maps.

## Scope and limits

The selector check applies to literal strings and templates without interpolation
inside owned sub-elements, including nested sub-elements, typed/shared styles,
JSX/Storybook styles, and configured style helpers. TypeScript wrappers and
statically computed sub-element and `$` keys are supported.

Root `$` values, selector arguments to `tastyStatic()` or `useGlobalStyles()`,
unrelated objects, and dynamic selectors are outside the selector check.

There is no autofix or editor suggestion: choosing between a root state map and
a descendant selector changes which elements receive the styles.

## Options

None.

# tasty/prefer-local-state-alias

Reports a string constant that is used only in the state keys of one styles object, where a local state alias can declare it.

**Presets:** warning in recommended and strict. **Fix:** none.

**On Tasty 3**, state maps have other keys. Read [the page for Tasty 3](https://github.com/tenphi/tasty/blob/@tenphi/eslint-plugin-tasty@1.28.0/packages/eslint-plugin/docs/rules/prefer-local-state-alias.md) instead.

## Why

Tasty declares a state for one component in its styles: an `'@name': '<state expression>'` key, used as `'@name'` in any state key of those styles and their sub-elements. A JavaScript constant spliced into computed keys does the same job outside the styles, in JavaScript rather than in Tasty's syntax. The alias keeps the state with the only styles that use it, under a name.

The CSS is the same either way. This is not about runtime cost: [`tasty/no-runtime-styles-mutation`](no-runtime-styles-mutation.md) accepts module constants on purpose.

## Examples

```js
// ❌ 'CLEAR_TEXT_MOVING' is used only in the state keys of one styles object. Declare it there as a local state alias, '@clear-text-moving': '…', and write '@clear-text-moving' in those keys.
const CLEAR_TEXT_MOVING = 'clear-text & (.react-draggable-dragging | .resizing)';

const Card = tasty({
  styles: {
    radius: { _: '0.5r', [CLEAR_TEXT_MOVING]: '$host-radius' },
    fill: { _: false, [CLEAR_TEXT_MOVING]: '#surface' },
  },
});

// ✅ A local state alias
const Card = tasty({
  styles: {
    '@clear-text-moving': 'clear-text & (.react-draggable-dragging | .resizing)',
    radius: { _: '0.5r', '@clear-text-moving': '$host-radius' },
    fill: { _: false, '@clear-text-moving': '#surface' },
  },
});
```

Template keys work the same way:

```ts
// ❌ Both constants are reported.
const TOP_LIT = 'resizing-top | :has(> [data-edge="top"]:hover)';
const LEFT_LIT = 'resizing-left | :has(> [data-edge="left"]:hover)';

const WINDOW_STYLES: Styles = {
  border: {
    _: '#border',
    [TOP_LIT]: '#border, top #primary',
    [LEFT_LIT]: '#border, left #primary',
    [`(${TOP_LIT}) & (${LEFT_LIT})`]: '#border, top left #primary',
  },
};

// ✅
const WINDOW_STYLES: Styles = {
  '@top-lit': 'resizing-top | :has(> [data-edge="top"]:hover)',
  '@left-lit': 'resizing-left | :has(> [data-edge="left"]:hover)',
  border: {
    _: '#border',
    '@top-lit': '#border, top #primary',
    '@left-lit': '#border, left #primary',
    '@top-lit & @left-lit': '#border, top left #primary',
  },
};
```

## What is reported

A `const` whose value is a plain string (a string literal or a template literal without interpolation, with or without `as const` or `satisfies`), reported once, at its declaration, when:

- it is not exported;
- every use of it is in a state key of a style object the plugin recognizes, and `'@alias'` can replace it there without changing what the key means. That holds for a whole computed key (`[X]`), and for an interpolation in a template key that is the whole key or sits in its own parentheses (`` `(${X}) & hovered` ``). The rule does not look inside a function such as `:has(…)`, `@media(…)` or `@root(…)`, or inside an attribute value;
- all those state maps belong to one root styles object. Sub-elements count toward their root, which their aliases see.

The message suggests an alias named after the constant (`CLEAR_TEXT_MOVING` or `clearTextMoving` → `@clear-text-moving`). When that name is taken, by a built-in (`@media`), by an alias in `states` of your tasty config, by any `@name` already written in the file, or by the suggestion for another constant, the suggestion gets a number (`@mobile-2`). A local alias wins over a global one of the same name, and styles merge (variants, spreads, `mergeStyles`), so reusing a name could change other keys. Aliases in styles from another module are out of the rule's sight: check them when these styles merge with imported ones.

## Not reported

- An exported constant, or one used anywhere else: as a value, a prop (`collapseState={COMPACT}`), in another constant, in a type.
- A constant that several components use. Each would need its own copy of the alias; a state that is shared belongs in `states` of `configure()`, which is a design-system decision.
- A constant used across a component's `styles` and its `variants`, or across several `mergeStyles` arguments. They merge into one object, but the rule leaves them alone.
- A value that is not a plain string (a number, a call, a template with interpolation), the default state `_` and the fallback floor `__`.
- An interpolation that is neither the whole key nor in its own parentheses, even where the alias would fit. An alias is one unit, like an expression in parentheses, and Tasty's `|` binds tighter than `&`: with `X = 'a & b'`, `` `${X} | hovered` `` means `a & (b | hovered)`, while `'@x | hovered'` means `(a & b) | hovered`.
- Objects the plugin does not read as styles, such as an unannotated `SCREAMING_CASE` constant or a loose state map passed as a style prop.

## Options

None.

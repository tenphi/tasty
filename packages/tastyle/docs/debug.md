# Debugging Styles

How to find out why a style looks wrong. Start with your question:

| Question | Use |
| --- | --- |
| Which CSS do these styles give? | [`tastyle styles`](#see-the-css-of-a-style) |
| Which rule wins on this element? Does this token have a value here? | [The browser's DevTools](#look-at-the-element) |
| What is the CSS of this element as text, for a test, a script or an agent? | [`getCSSTextForNode(element)`](#get-the-css-as-text) |
| What is all the CSS that Tasty wrote? | [`getCSSText()`](#get-the-css-as-text) |

Look at the console first. In development, Tasty warns about what it can't read, such as a state key with a mistake or the color `#dark/50`. To see warnings in another mode, run `localStorage.TASTY_DEBUG = 'true'` in the console and reload the page. A production build has only some of them.

## See the CSS of a style

`tastyle styles`, from the package [`tastyle`](getting-started.md#install), prints the CSS of a styles object. It needs no page:

```sh
npx tastyle styles '{"fill":{"_":"#surface","hovered":"#surface-hover","disabled":"#disabled"}}'
```

```css
.tt3hk5s.tt3hk5s:where(:not([data-disabled]):not([data-hovered])) {
  background-color: var(--surface-color);
}

.tt3hk5s.tt3hk5s:where([data-hovered]:not([data-disabled])) {
  background-color: var(--surface-hover-color);
}

.tt3hk5s.tt3hk5s:where([data-disabled]) {
  background-color: var(--disabled-color);
}
```

- **`.tt3hk5s.tt3hk5s`** is one class, written twice so that it wins over a single class in other CSS. An element has a few such classes, one for each group of styles.
- **`:where(…)`** has the state. `[data-hovered]` is the key `hovered`. `:not([data-disabled])` is there because `disabled` comes later in the map, so it wins over `hovered`.

## Look at the element

Select the element in the DevTools of your browser and look at its rules. What do you see?

- **No class such as `tt3hk5s`.** The component doesn't pass `className` on to the element.
- **The rule is there, but struck out.** Another one wins, such as a `style` attribute or CSS that isn't Tasty's.
- **The rule isn't there.** Its [state is off](#a-state-that-is-off), or it is a [container query without a container](#a-container-query-without-a-container).
- **The rule is there, but does nothing.** Its [token has no value](#a-token-without-a-value).
- **The rule is there, but your style isn't in it.** The browser can't read the value, so it drops it. [`tastyle styles`](#see-the-css-of-a-style) prints the value.

### A state that is off

In other CSS, DevTools shows the rule that lost, struck out. In Tasty, only one state of a map matches at a time. The rules of the others don't match at all, so DevTools doesn't show them. If you miss the rule of `hovered`, the element isn't in that state, or a later key of the map wins.

Compare the attributes of the element with the key: `hovered` needs `data-hovered`, and `:hover` is the pseudo-class. See [where a state comes from](interactive-states.md#1-where-a-state-comes-from). To try a state:

- **A pseudo-class**, such as `:hover`: turn it on in DevTools. In Chrome, that is `:hov` above the rules.
- **A key**, such as `hovered`: add the attribute `data-hovered` to the element by hand.

### A sub-element

A sub-element has no class of its own. The class of the root styles it: `.tkdfn75.tkdfn75:where([data-hovered]) [data-element="Title"]`. So `hovered` is a state of the root, and you set its attribute there. Only [`@own()`](dsl.md#own--sub-elements-own-state) reads a state of the sub-element.

### A token without a value

`var(--surface-color)` is empty when nothing gives `#surface` a value for this element. Look for `--surface-color` in the computed styles. If it isn't there, set it in [`configure({ tokens })`](configuration.md#design-tokens) or in the styles of an element around this one. A portal is not inside of that element.

If a style on another part of the page sets the token, it isn't empty here: a color is `transparent`, and a length is `0px`. See [Auto Property Types](configuration.md#auto-property-types).

### A container query without a container

`@(w < 400px)` asks the closest element around this one that has a `containerType`. Without such an element, neither this key nor `_` matches, and the style has no value at all. Set `containerType: 'inline-size'` on an element around it, or add a [`__` value](dsl.md#__--fallback-floor), which always applies.

## Get the CSS as text

```ts
import { gc, getCSSText, getCSSTextForNode } from '@tastyle/react';

const card = document.querySelector('.card')!;

getCSSTextForNode(card); // the rules of the card and of everything in it
getCSSText(); // all the rules that Tasty wrote, without raw CSS
gc({ force: true }); // the second call deletes the rules that no element uses
```

- **You get the rules of every state**, not only those that match now. For the value that an element has, call `getComputedStyle(element)`.
- **Pass the root of a component.** For a sub-element alone, the text is empty.
- **CSS from a server isn't in the text.** It is in the elements `<style data-tastyle-ssr>` and `<style data-precedence="tasty">`. On the server, read [`collector.getCSS()`](ssr.md#serverstylecollector).
- **`<style data-tasty>` looks empty in DevTools**, because Tasty adds the rules with `insertRule()`. `getCSSText()` shows them.
- **In a shadow root**, pass it: `getCSSTextForNode(element, { root })`.

`gc()` deletes a rule only when an earlier call, at least 10 seconds before, found it unused too: [Unused styles](injector.md#unused-styles). For a snapshot of the CSS in a test, see [Tests](injector.md#tests).

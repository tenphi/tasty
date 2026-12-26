# Comparison

This page helps you decide if Tasty is the right tool. If you have decided, go on to the [Adoption Guide](adoption.md).

Tasty is a styling engine for design systems, with an API for React. Choose it when your components have many states, variants and themes that apply at the same time, and you want one place that says which of them wins. Other tools are better at other things: utilities in the markup, atomic CSS, or plain CSS in TypeScript.

---

## High-level positioning

| System              | What it is                           | You write                                                        | Which style wins                                 | Server Components            | Best for                                          |
| ------------------- | ------------------------------------ | ---------------------------------------------------------------- | ------------------------------------------------ | ---------------------------- | ------------------------------------------------- |
| **Tasty**           | Styling engine for design systems    | Styles objects with state maps, tokens, recipes and sub-elements | The last matching state: selectors never overlap | Yes                          | Shared components with many states                |
| **Tailwind CSS**    | Utility classes                      | Classes in the markup                                            | The order that the framework gives to utilities  | Yes, no JavaScript           | Apps styled directly in the markup                |
| **Panda CSS**       | Typed styling engine with atomic CSS | Typed style objects, recipes, generated components               | Atomic CSS, with static analysis                 | Yes, extracted at build time | Typed components and recipes with extracted CSS   |
| **vanilla-extract** | Stylesheets in TypeScript            | `.css.ts` files, theme contracts                                 | The CSS cascade                                  | Yes, extracted at build time | Static CSS and full control of it                 |
| **StyleX**          | Compiler for atomic CSS              | Style objects                                                    | The last style that you apply                    | Yes, extracted at build time | Large apps that want small CSS with a fixed order |
| **Emotion**         | CSS-in-JS for components             | Styled components, `css` props, objects or strings               | The CSS cascade                                  | No, needs `'use client'`     | Flexible styling of single components             |

---

## What makes Tasty different

In CSS, two rules that match the same element compete:

```css
.btn:hover {
  background: dodgerblue;
}
.btn[disabled] {
  background: gray;
}
```

A button that is hovered **and** disabled matches both, with equal specificity. The later rule wins, so swapping the two turns the disabled button blue.

In Tasty, one state map has all the values, and the last state that matches wins:

```tsx
fill: {
  _: 'royalblue',
  ':hover': 'dodgerblue',
  '[disabled]': 'gray',
}
```

Tasty compiles it to selectors of which only one can match:

```css
.t0.t0:where(:not([disabled]):not(:hover)) { background-color: royalblue; }
.t0.t0:where(:not([disabled]):hover) { background-color: dodgerblue; }
.t0.t0:where([disabled]) { background-color: gray; }
```

The order of the rules in the stylesheet doesn't matter. Other tools fix the order of the rules, or keep class names from colliding. In Tasty, only one rule of such a map applies at a time, and the map can hold any state: a pseudo-class, a modifier, a media or container query, `@supports`, `:has()`, or a state of the root or a parent.

Around that, Tasty has what a design system needs:

- **Typed props.** `styleProps` exposes chosen styles as props, `modProps` states, `tokenProps` values of one instance, and `variants` whole looks. [React API](react-api.md)
- **Sub-elements.** One definition styles a component and its parts, and the parts follow the states of the root. [Sub-element Styling](react-api.md#sub-element-styling)
- **Tokens, units, recipes and presets** that the team defines once. [Configuration](configuration.md)
- **Animated custom properties.** Tasty registers `@property` from the value that you give. [`@property`](dsl.md#properties-property)
- **Checks.** An [ESLint and Oxlint plugin](https://github.com/tenphi/tasty/tree/main/packages/eslint-plugin#readme) with more than 40 rules, types for your own tokens and presets, and tools for AI agents. [AI coding agents](../README.md#ai-coding-agents)

---

## Comparison by system

### Tasty vs Tailwind CSS

With Tailwind, developers style the markup directly, in a vocabulary that the framework owns. With Tasty, the design system defines the vocabulary, and apps use its components.

Take a button with hover, disabled and a danger theme. With Tailwind, the theme is a condition in JavaScript:

```tsx
<button className={cn(
  'bg-primary text-white cursor-pointer',
  'hover:bg-primary-hover active:bg-primary-pressed',
  'disabled:bg-surface disabled:text-text-40 disabled:cursor-not-allowed',
  theme === 'danger' && 'bg-danger hover:bg-danger-hover active:bg-danger-pressed',
)}>
```

Tailwind has one order of variants for the whole app, in which `disabled:` comes after `hover:`. `bg-primary` and `bg-danger` are equal, so `cn()` has to remove one of them, for example with `tailwind-merge`.

In Tasty, the theme is one more state:

```tsx
const Button = tasty({
  as: 'button',
  styles: {
    fill: {
      _: '#primary',
      ':hover': '#primary-hover',
      ':active': '#primary-pressed',
      'theme=danger': '#danger',
      'theme=danger & :hover': '#danger-hover',
      'theme=danger & :active': '#danger-pressed',
      disabled: '#surface',
    },
    color: { _: '#on-primary', disabled: '#text.40' },
    cursor: { _: 'pointer', disabled: 'not-allowed' },
  },
});
```

`disabled` is the last state, so it wins over the others.

Choose Tailwind to style an app fast, with utilities that everybody knows. Choose Tasty to give apps components with a fixed set of props and states.

### Tasty vs Panda CSS

Panda is close to Tasty: both have typed styles, recipes, tokens and style props. Panda generates atomic CSS from a static analysis of your code. Tasty has a style language of its own, with state maps, units and sub-elements.

Choose Panda for typed styles, recipes and extracted CSS. Choose Tasty when the hard part is which state wins.

### Tasty vs vanilla-extract

vanilla-extract writes static CSS from TypeScript, with typed themes, and leaves the architecture to you. The rules of the cascade apply: order, layers and specificity are yours to manage. Tasty manages them for you, and brings the architecture: components, sub-elements, tokens and states.

Choose vanilla-extract for full control and static CSS. Choose Tasty for components that many people extend.

### Tasty vs StyleX

Both make the result predictable, in different ways. StyleX compiles each declaration to an atomic class, and the last style that you apply wins. Tasty compiles the states of one property to selectors that never overlap.

Choose StyleX for a large app that wants small CSS and predictable composition. Choose Tasty for components whose states meet in many ways.

### Tasty vs Emotion

Emotion styles single components, with much freedom. Tasty gives a whole system one language with checks, and its styles are data that an extension can merge or replace state by state.

Emotion uses React context, so its components need `'use client'`. `tasty()` components work in Server Components as they are.

---

## Where styles are computed

The same styles can become CSS in three places:

- **In the browser**, as React renders.
- **On the server**, with `tasty()` and all its features. Where React only renders on the server, as in Astro without islands, no Tasty code goes to the browser.
- **At build time**, with `tastyStatic()` or a build script. The result is class names and a CSS file for any framework. It has the style language, but no component features such as `styleProps`, `variants` and `<Card.Title>`.

[Choosing a rendering mode](getting-started.md#choosing-a-rendering-mode) says which to use. [Runtime Benchmarks](runtime-benchmarks.md) has the cost of rendering in the browser.

---

## When Tasty is a strong fit

- You build components that several people or apps share.
- Their states, variants and themes apply at the same time.
- One team decides what apps can change.
- You need the same styles in the browser, on the server and at build time.

## When another tool may be a better fit

- You style an app directly, without shared components.
- Your components have few states.
- You want a vocabulary that new people know already.
- You want plain CSS, with nothing between you and the cascade.

---

## Learn more

- [README](../README.md) — overview and quick start
- [Style DSL](dsl.md) — state maps, tokens, units, extending semantics, keyframes, @property
- [React API](react-api.md) — `tasty()` factory, component props, variants, sub-elements, style functions
- [Style Properties](styles.md) — the style properties that Tasty adds to CSS
- [Configuration](configuration.md) — tokens, recipes, custom units, style handlers, and TypeScript extensions
- [Build-Time Extraction (`tastyStatic`)](tasty-static.md) — static styling, compiled during the build
- [Adoption Guide](adoption.md) — how to bring Tasty into existing components
- [Server-Side Rendering](ssr.md) — SSR setup for Next.js, Astro, and generic frameworks

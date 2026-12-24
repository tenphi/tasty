# Typography

A new brand asks for a slightly lighter caption. A shared preset gives every caption the change, while price labels and headings keep their own weight.

## 1. Use a preset

A preset is a named text style from the project's config. `tasty:config` lists the names; use one of them, never a raw font size.

```tsx
const Option = tasty({
  styles: {
    preset: { _: 't2', selected: 't2 / strong', 'size=small': 't3' },
    Hint: { preset: 't3', color: '#text-secondary' },
  },
});
```

- `preset` sets the font size, line height, letter spacing, font weight, font style, text transform and font family. Don't set those properties beside it, unless one must differ from the preset.
- **Modifiers** follow a `/`: `strong` (or `bold`), `italic`, `tight` (line height equal to the font size), `normal` (`line-height: normal`) and `icon` (the font size and line height of an icon). They combine: `'t2 / strong tight'`.
- **Modifiers alone** keep the inherited preset: `preset: 'strong'` makes the text bold at its parent's size.
- **An icon in text** gets `preset: 'icon'`, which sizes it to the `iconSize` of the preset around it.
- **The font family** is `font`: `font: 'monospace'` for the mono stack, `font: true` for the sans one. A preset can set its own.
- **A change of preset animates** with `transition: 'preset'`.

[`preset`](styles.md#preset), [`font`](styles.md#font)

## 2. Define presets

The design system defines its presets once, in `configure()`:

```tsx
import { configure } from '@tastyle/react';

configure({
  presets: {
    default: {
      fontSize: '14px',
      lineHeight: '20px',
      fontWeight: '400',
      boldFontWeight: '600',
    },
    t2: { fontSize: '16px', lineHeight: '24px', fontWeight: '400' },
    t3: {
      fontSize: '14px',
      lineHeight: '20px',
      fontWeight: '400',
      iconSize: '16px',
    },
    h1: {
      fontSize: { _: '32px', '@media(w < 768px)': '24px' },
      lineHeight: '1.2',
      fontWeight: '700',
    },
  },
});
```

- `fontSize`, `lineHeight` and `fontWeight` are required; `letterSpacing` defaults to `normal`. `boldFontWeight`, `iconSize`, `textTransform`, `fontFamily` and `fontStyle` are optional, and a preset that leaves one out takes the `default` preset's.
- Write a length with its unit, `'16px'`: a number gets no unit here. A `lineHeight` without a unit is a ratio.
- A value can be a state map, for a size that changes with the screen or the theme.
- Each preset becomes tokens, such as `$t2-font-size`. A token of the same name in `tokens` wins.
- The modifier words (`strong`, `bold`, `italic`, `icon`, `tight`, `normal`) can't be preset names.
- List new names in `tasty.config.ts` for the linter, and in `TastyPresetNames` for autocomplete. `tasty:config-sync` checks the list. [Registering your names](configuration.md#registering-your-names-and-extensions)

[Typography presets](configuration.md#typography-presets)

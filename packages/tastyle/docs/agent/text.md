# Change typography

Find the closest preset with `pnpm exec tastyle config`. Check its definition and modifiers before changing a shared preset. This example uses the [price preset](system.md#runtime).

```tsx
import { tasty } from '@tastyle/react';

const Amount = tasty({
  as: 'span',
  styles: {
    preset: { '': 'price', overdue: 'price / strong' },
    Unit: { preset: 'italic' },
  },
  elements: { Unit: 'span' },
});

<Amount mods={{ overdue: true }}>
  12 <Amount.Unit>EUR</Amount.Unit>
</Amount>;
```

- A preset name selects the type scale. A modifier alone keeps the inherited scale. After `/` combine modifiers, e.g. `price / strong tight`. Use `icon` for the surrounding preset’s icon size.
- `strong` uses the configured bold weight. Choose a semantic element separately when the content needs emphasis. `font` selects the font family.
- To add a preset, define `fontSize`, `lineHeight` and `fontWeight` in `configure({ presets })`. Optional fields fall back to the `default` preset. Explicit tokens like `$price-font-weight` take precedence over generated values. [Preset fields](../typography.md#2-define-presets)
- Add the name to the project’s checked `presets` list. [Register suggestions](types.md).

Toggle `overdue`. Compare computed weight, size and line height. The unit stays italic. If a change affects every label, check the preset and theme tokens before adding an override.

import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './prefer-shorthand-property.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

// A path inside a directory carrying `ownedSources` in its tasty.config.json.
// The file itself need not exist — only the config the loader walks up to does.
const OWNED_SOURCES_FIXTURE = 'test/fixtures/owned-sources/component.tsx';
const FONT_OVERRIDE_HINT =
  " Replacing 'font' can reset its other values. For independent overrides, expose the part you need to change as a token with a default in the original 'font', keep its other values, and set it via the 'tokens' prop.";
const PRESET_OVERRIDE_HINT =
  " Replacing 'preset' can reset its other values. For independent typography overrides, use the CSS value tokens referenced by a named preset in the original styles, keep its other values, and set it via the 'tokens' prop. Keep preset names and modifiers static.";
const BORDER_OVERRIDE_HINT =
  " For independent overrides, expose the part you need to change as a token with a default in the base component's 'border', keep its other values, and set it via the 'tokens' prop.";

const GAP_OVERRIDE_HINT =
  " Replacing 'gap' can reset its other values. For independent overrides, expose the part you need to change as a token with a default in the original 'gap', keep its other values, and set it via the 'tokens' prop.";

tester.run('prefer-shorthand-property', rule, {
  valid: [
    // No preset reproduces an arbitrary line height, and the preset handler
    // lets `lineHeight` override a preset's, so a complete style keeps it.
    ...['0', "'0'", "'1'", "'1.5'", "'16px'", "'4x'", "'normal'"].map(
      (value) => ({
        code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { display: 'flex', lineHeight: ${value} } });
      `,
      }),
    ),
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { preset: 't3', lineHeight: '4x' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '#purple', radius: '1r' } });
      `,
    },
    // A motion longhand can override one part of an existing effect. A
    // shorthand rewrite could reset its other parts, including a timeline.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: {
          transition: 'fill',
          transitionDuration: { hovered: '$slow-duration' },
          animation: 'pulse $duration infinite',
          animationDuration: { hovered: '$slow-duration' },
          animationTimeline: 'view()',
          animationRange: 'entry 0% cover 100%',
        } });
      `,
    },
    // Extending a component imported from a package: the token seam would have
    // to be added to someone else's file, and the shorthand rewrite would
    // clobber the base, so there is nothing actionable left to report.
    {
      code: `
        import { tasty } from '@tastyle/react';
        import { Button } from '@uikit/button';
        tasty(Button, { styles: { borderColor: '#purple' } });
      `,
    },
    // Same through a namespace import — the root identifier carries the source.
    {
      code: `
        import { tasty } from '@tastyle/react';
        import * as UI from '@uikit';
        tasty(UI.Button, { styles: { backgroundColor: '#purple' } });
      `,
    },
    // A `styles` prop on an imported component is an override layer too.
    {
      code: `
        import { Card } from '@uikit/card';
        const view = <Card styles={{ borderColor: '#purple' }} />;
      `,
    },
    // A type assertion must not hide the base's origin: reading `Button as any`
    // as an unknown base would promote an imported component to "owned" and
    // produce a warning the author cannot act on.
    {
      code: `
        import { tasty } from '@tastyle/react';
        import { Button } from '@uikit/button';
        tasty(Button as any, { styles: { borderColor: '#purple' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        import { Button } from '@uikit/button';
        tasty(Button!, { styles: { backgroundColor: '#purple' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        import * as UI from '@uikit';
        tasty((UI.Button as any)!, { styles: { borderColor: '#purple' } });
      `,
    },
    // A package NOT listed in `ownedSources` stays silent even next to a config
    // that lists another one.
    {
      code: `
        import { tasty } from '@tastyle/react';
        import { Button } from '@uikit/button';
        tasty(Button, { styles: { borderColor: '#purple' } });
      `,
      filename: OWNED_SOURCES_FIXTURE,
    },
    // In a multi-column layout, `columnGap` is the only way to space the
    // columns: Tasty's `gap` on a block becomes margins on the children.
    ...['columnCount: 3', "columnWidth: '20ch'", "columns: '2 20ch'"].map(
      (layout) => ({
        code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${layout}, columnGap: '2x' } });
      `,
      }),
    ),
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { Body: { columnCount: { _: 1, wide: 3 }, columnGap: '2x' } } });
      `,
    },
    // The style of one side or limit sets only that. Without the base style as
    // one value in the same object, no shorthand gives the same CSS.
    ...[
      `tasty({ styles: { paddingTop: '2x', maxWidth: '100%', top: 0 } })`,
      `tasty({ styles: { paddingBlockStart: '2x', borderTop: '1bw' } })`,
      `tasty({ styles: { minWidth: '10x', maxWidth: '20x' } })`,
      `tasty({ styles: { padding: '1x', marginTop: '2x' } })`,
      `tasty({ styles: { padding: false, paddingTop: '2x' } })`,
      `tasty({ styles: { padding: size, paddingTop: '2x' } })`,
      `tasty({ styles: { padding: { _: '1x', big: '2x' }, paddingTop: 0 } })`,
      `tasty({ styles: { padding: '1x', paddingTop: { _: 0, big: '2x' } } })`,
      `tasty({ styles: { padding: '1x', Body: { paddingTop: '2x' } } })`,
      // The base can have a style for the side, which wins over `padding`.
      `tasty(Base, { styles: { padding: '1x', paddingTop: '2x' } })`,
      `tasty({ variants: { big: { padding: '1x', paddingTop: '2x' } } })`,
    ].map((code) => ({
      code: `import { tasty } from '@tastyle/react'; ${code};`,
    })),
  ],
  invalid: [
    ...[
      ["padding: '1x', paddingTop: '2x'", "padding: '..., ... top'"],
      ["border: true, borderLeft: '2bw'", "border: '..., ... left'"],
      ["width: '10x', maxWidth: '100%'", "width: '{min} {size} {max}'"],
      [
        "blockPadding: '1x', paddingBlockEnd: 0",
        "blockPadding: '..., ... end'",
      ],
    ].map(([styles, alternative]) => ({
      code: `import { tasty } from '@tastyle/react'; tasty({ styles: { ${styles} } });`,
      errors: [
        {
          messageId: 'preferOneStyle' as const,
          data: {
            native: styles.match(/, (\w+)/)![1],
            property: styles.match(/^\w+/)![0],
            alternative,
          },
        },
      ],
    })),
    // `font` takes a CSS-wide keyword without its fallback fonts.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fontFamily: 'inherit' } });
      `,
      errors: [
        {
          messageId: 'preferShorthand',
          data: {
            native: 'fontFamily',
            alternative: "font: '...'",
            overrideHint: FONT_OVERRIDE_HINT,
          },
        },
      ],
    },
    // Beside a font size, only `fontSize` is reported: `lineHeight` can
    // override whatever preset replaces it.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fontSize: '14px', lineHeight: '20px' } });
      `,
      errors: [
        {
          messageId: 'preferShorthand',
          data: {
            native: 'fontSize',
            alternative: "preset: '...'",
            overrideHint: PRESET_OVERRIDE_HINT,
          },
        },
      ],
    },
    // An extension layer still reports `lineHeight` over an owned base.
    {
      code: `
        import { tasty } from '@tastyle/react';
        const Base = tasty({ styles: { preset: 't3' } });
        tasty(Base, { styles: { lineHeight: 0 } });
      `,
      errors: [{ messageId: 'preferShorthandExtending' }],
    },
    // A real font stack still points at `font`.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fontFamily: 'Inter' } });
      `,
      errors: [
        {
          messageId: 'preferShorthand',
          data: {
            native: 'fontFamily',
            alternative: "font: '...'",
            overrideHint: FONT_OVERRIDE_HINT,
          },
        },
      ],
    },
    {
      // `backgroundColor` decides here. As two `fill` keys, the last one would.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { backgroundColor: '#purple', fill: '#white' } });
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    {
      // Both render here, while `fill` gives way to `background`.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { background: 'url(/a.png)', backgroundColor: '#purple' } });
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { backgroundColor: '#purple' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '#purple' } });
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { borderRadius: '6px' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { radius: '6px' } });
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    {
      // No safeFix for the image mapping → report-only.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { backgroundImage: 'url(/img.png)' } });
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { gridTemplateColumns: '1fr 2fr' } });
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { lineClamp: 3 } });
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    // `gap` takes both parts in one value. The longhands are reported without
    // a fix: the two values have to be combined by hand.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { display: 'grid', rowGap: '1x', columnGap: '2x' } });
      `,
      errors: ['rowGap', 'columnGap'].map((native) => ({
        messageId: 'preferShorthand' as const,
        data: {
          native,
          alternative: "gap: '{row} {column}'",
          overrideHint: GAP_OVERRIDE_HINT,
        },
      })),
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { flow: 'column', gap: '1x', rowGap: { _: '1x', compact: '0' } } });
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    // A multi-column layout keeps `columnGap`, but not `rowGap`.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { columnCount: 3, columnGap: '2x', rowGap: '1x' } });
      `,
      errors: [
        {
          messageId: 'preferShorthand',
          data: {
            native: 'rowGap',
            alternative: "gap: '{row} {column}'",
            overrideHint: GAP_OVERRIDE_HINT,
          },
        },
      ],
    },
    // The multi-column key has to be in the same style object.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { columnCount: 3, Body: { columnGap: '2x' } } });
      `,
      errors: [
        {
          messageId: 'preferShorthand',
          data: {
            native: 'columnGap',
            alternative: "gap: '{row} {column}'",
            overrideHint:
              GAP_OVERRIDE_HINT +
              ' Declare the default on the component root so this sub-element inherits the token.',
          },
        },
      ],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty(Grid, { styles: { rowGap: '2x' } });
      `,
      errors: [
        {
          messageId: 'preferShorthandExtending',
          data: {
            native: 'rowGap',
            alternative: "gap: '{row} {column}'",
            property: 'gap',
            overrideHint:
              " For independent overrides, expose the part you need to change as a token with a default in the base component's 'gap', keep its other values, and set it via the 'tokens' prop.",
          },
        },
      ],
    },
    // Extension layers merge per key, so the rename would replace the base
    // component's whole property: the fix is withheld and the report points at
    // a token seam in the base instead.
    // `Button` is not imported, so it is declared in this very file — the base is
    // the author's to change and the seam is worth naming. An unresolvable base
    // lands here too: silence is for a base that is demonstrably someone else's.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty(Button, { styles: { borderColor: '#purple' } });
      `,
      errors: [
        {
          messageId: 'preferShorthandExtending',
          data: {
            native: 'borderColor',
            alternative: "border: '...'",
            property: 'border',
            overrideHint: BORDER_OVERRIDE_HINT,
          },
        },
      ],
    },
    // Even the carry-over renames lose their fix here — `fill` replaces the
    // base's whole `fill`, including a state map the layer never mentioned.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty(Button, { styles: { backgroundColor: '#purple' } });
      `,
      errors: [
        {
          messageId: 'preferShorthandExtending',
          data: {
            native: 'backgroundColor',
            alternative: "fill: '...'",
            property: 'fill',
            overrideHint:
              " For independent overrides, expose the part you need to change as a token with a default in the base component's 'fill', keep its other values, and set it via the 'tokens' prop.",
          },
        },
      ],
    },
    // Sub-element objects inherit the layer's extending context.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty(Button, { styles: { Icon: { borderRadius: '6px' } } });
      `,
      errors: [
        {
          messageId: 'preferShorthandExtending',
          data: {
            native: 'borderRadius',
            alternative: "radius: '...'",
            property: 'radius',
            overrideHint:
              " For independent overrides, expose the part you need to change as a token with a default in the base component's 'radius', keep its other values, and set it via the 'tokens' prop. Declare the default on the component root so this sub-element inherits the token.",
          },
        },
      ],
    },
    {
      code: `
        import { tastyStatic } from '@tastyle/compiler/static';
        tastyStatic(Base, { outlineColor: '#purple' });
      `,
      errors: [
        {
          messageId: 'preferShorthandExtending',
          data: {
            native: 'outlineColor',
            alternative: "outline: '...'",
            property: 'outline',
            overrideHint:
              " For independent overrides, expose the part you need to change as a token with a default in the base style definition's 'outline', keep its other values, and set its CSS custom property on the target element.",
          },
        },
      ],
    },
    // Selector mode is not an extension layer — the fix stands.
    {
      code: `
        import { tastyStatic } from '@tastyle/compiler/static';
        tastyStatic('.card', { backgroundColor: '#purple' });
      `,
      output: `
        import { tastyStatic } from '@tastyle/compiler/static';
        tastyStatic('.card', { fill: '#purple' });
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    // A relative import is this project's own file, so the seam is actionable.
    {
      code: `
        import { tasty } from '@tastyle/react';
        import { Button } from './button';
        tasty(Button, { styles: { borderColor: '#purple' } });
      `,
      errors: [
        {
          messageId: 'preferShorthandExtending',
          data: {
            native: 'borderColor',
            alternative: "border: '...'",
            property: 'border',
            overrideHint: BORDER_OVERRIDE_HINT,
          },
        },
      ],
    },
    // A `styles` prop is an override layer over the component's own styles —
    // reported without a fix, like any other layer. The base definition in the
    // same file is clean.
    {
      code: `
        import { tasty } from '@tastyle/react';
        const Card = tasty({ styles: { padding: '1x' } });
        const view = <Card styles={{ borderColor: '#purple' }} />;
      `,
      errors: [
        {
          messageId: 'preferShorthandExtending',
          data: {
            native: 'borderColor',
            alternative: "border: '...'",
            property: 'border',
            overrideHint: BORDER_OVERRIDE_HINT,
          },
        },
      ],
    },
    // The same assertion over a base that IS this project's still reports, so the
    // unwrapping resolves the name rather than swallowing the case.
    {
      code: `
        import { tasty } from '@tastyle/react';
        import { Card } from './card';
        tasty(Card as any, { styles: { borderColor: '#purple' } });
      `,
      errors: [
        {
          messageId: 'preferShorthandExtending',
          data: {
            native: 'borderColor',
            alternative: "border: '...'",
            property: 'border',
            overrideHint: BORDER_OVERRIDE_HINT,
          },
        },
      ],
    },
    // An `as const` selector is still selector mode, so the fix stands.
    {
      code: `
        import { tastyStatic } from '@tastyle/compiler/static';
        tastyStatic('.card' as const, { backgroundColor: '#purple' });
      `,
      output: `
        import { tastyStatic } from '@tastyle/compiler/static';
        tastyStatic('.card' as const, { fill: '#purple' });
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        const create = (borderRadius) => tasty({ styles: { borderRadius } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        const create = (borderRadius) => tasty({ styles: { radius: borderRadius } });
      `,
      errors: [{ messageId: 'preferShorthand' }],
    },
    // The spread can have a `fill`, which decides.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ...base, backgroundColor: '#purple' } });
      `,
      output: null,
      errors: [{ messageId: 'preferShorthand' }],
    },
    // `ownedSources: ['@my-org/*']` in the fixture's tasty.config.json opts a
    // design system published from this monorepo back in.
    {
      code: `
        import { tasty } from '@tastyle/react';
        import { Button } from '@my-org/ui';
        tasty(Button, { styles: { borderColor: '#purple' } });
      `,
      filename: OWNED_SOURCES_FIXTURE,
      errors: [
        {
          messageId: 'preferShorthandExtending',
          data: {
            native: 'borderColor',
            alternative: "border: '...'",
            property: 'border',
            overrideHint: BORDER_OVERRIDE_HINT,
          },
        },
      ],
    },
  ],
});

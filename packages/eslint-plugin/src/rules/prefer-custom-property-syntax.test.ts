import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './prefer-custom-property-syntax.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

tester.run('prefer-custom-property-syntax', rule, {
  valid: [
    // `$Gap` is `--gap`, which is another property.
    `import { tasty } from '@tastyle/react';
      tasty({ styles: { width: 'var(--Gap)', fill: 'var(--Primary-color, var(--2XL))' } });`,
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '#purple', gap: '$spacing' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '#clear', color: '#current' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { border: '1bw solid #accent' } });
      `,
    },
    {
      // Custom property without a -color suffix is fine.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { gap: '$card-padding' } });
      `,
    },
    {
      // Non-tasty import — rule should not fire.
      code: `
        import { tasty } from 'somewhere-else';
        tasty({ styles: { fill: 'var(--accent-color)' } });
      `,
    },
    {
      // `-color` must END the name. `$purple-color-rgb` is its own property, not
      // `$purple-color` followed by `-rgb`; rewriting it to `#purple-rgb` produced
      // `var(--purple-rgb-color)`, which does not exist.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { gap: '$purple-color-rgb' } });
      `,
    },
    {
      // Same shape after one --fix pass had already run: must stay put.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: 'rgb($purple-color-rgb / 0.05)' } });
      `,
    },
    {
      // `-color` in the middle of a hand-authored name, likewise untouched.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { gap: '$cui-text-color-secondary' } });
      `,
    },
    {
      // `#current` is the keyword, so `$current-color` has no `#` form.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '$current-color', border: '1bw $current-color' } });
      `,
    },
    {
      // A style that takes no color drops `#accent`, or passes it on as it is.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fontSize: 'var(--accent-color)', padding: '$accent-color', opacity: 'var(--accent-color)' } });
      `,
    },
    {
      // fontStyle is a keyword handler and leaves #tokens literal.
      // Rewriting a working custom property would drop the declaration.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fontStyle: 'var(--emphasis-color)' } });
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fontStyle: '$emphasis-color' } });
      `,
    },
    {
      // React inline styles, not tasty. `#shadow-sm` is a correct rewrite *inside*
      // tasty and meaningless here — nothing resolves the token, so applying it
      // deleted the shadow. The variable name said `styles`; the type says otherwise,
      // and the type wins.
      code: `
        import { tasty } from '@tastyle/react';
        const styles: { wrapper: CSSProperties } = {
          wrapper: { boxShadow: '0px 1px 6px 0px var(--shadow-sm-color)' },
        };
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        const tableStyles: Record<string, CSSProperties> = {
          td: { color: 'var(--accent-color)' },
        };
      `,
    },
    {
      // Same shape, but annotated as tasty — still reported.
      code: `
        import { tasty } from '@tastyle/react';
        const real: Styles = { gap: '$spacing' };
      `,
    },
    {
      // Unannotated, but unmistakably a map of named CSS blocks: every key is a
      // block name rather than a style key, and every value is an object. The name
      // is the only evidence there was, and the shape overrules it.
      code: `
        import { tasty } from '@tastyle/react';
        const tableStyles = {
          table: { borderCollapse: 'collapse' },
          th: { color: 'var(--accent-color)' },
          td: { color: 'var(--accent-color)' },
        };
      `,
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        const styles = {
          root: { color: 'var(--accent-color)' },
          toolbar: { color: 'var(--accent-color)' },
        };
      `,
    },
  ],
  invalid: [
    // Every property expands `$name`: a pass-through handler, two colour
    // properties, and a state map under one.
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fontFamily: 'var(--font-sans)' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fontFamily: '$font-sans' } });
      `,
      errors: [{ messageId: 'preferCustomPropertySyntax' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: 'rgb(var(--purple-color-rgb) / 0.05)' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: 'rgb($purple-color-rgb / 0.05)' } });
      `,
      errors: [{ messageId: 'preferCustomPropertySyntax' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { color: 'var(--cui-text-color-secondary)' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { color: '$cui-text-color-secondary' } });
      `,
      errors: [{ messageId: 'preferCustomPropertySyntax' }],
    },
    {
      // A state map inherits the outer property's expansion rules.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { color: { _: 'var(--row-color-secondary)' } } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { color: { _: '$row-color-secondary' } } });
      `,
      errors: [{ messageId: 'preferCustomPropertySyntax' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { gap: 'var(--spacing)' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { gap: '$spacing' } });
      `,
      errors: [{ messageId: 'preferCustomPropertySyntax' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: 'var(--accent-color, black)' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '(#accent, black)' } });
      `,
      errors: [{ messageId: 'preferCustomPropertySyntax' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { margin: 'var(--gap, 1x)' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { margin: '($gap, 1x)' } });
      `,
      errors: [{ messageId: 'preferCustomPropertySyntax' }],
    },
    {
      // var() with a transparent fallback is normalized to #clear (one report,
      // the standalone keyword inside var() is not double-reported).
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: 'var(--accent-color, transparent)' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '(#accent, #clear)' } });
      `,
      errors: [{ messageId: 'preferCustomPropertySyntax' }],
    },
    {
      // Multiple var() in one value — both fixed in one --fix pass.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { border: 'var(--line) solid var(--accent-color)' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { border: '$line solid #accent' } });
      `,
      errors: [
        { messageId: 'preferCustomPropertySyntax' },
        { messageId: 'preferCustomPropertySyntax' },
      ],
    },
    {
      // $x-color → #x
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '$text-color' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '#text' } });
      `,
      errors: [{ messageId: 'preferColorToken' }],
    },
    {
      // The guard is per-property, not a blanket mute: `gap` does expand `$name`,
      // so the same value the `fill` case above leaves alone is still reported —
      // and with the full, correct property name.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { gap: 'var(--purple-color-rgb)' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { gap: '$purple-color-rgb' } });
      `,
      errors: [{ messageId: 'preferCustomPropertySyntax' }],
    },
    {
      // `-color` at the end still converts.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { shadow: '0 0 1x $purple-color' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { shadow: '0 0 1x #purple' } });
      `,
      errors: [{ messageId: 'preferColorToken' }],
    },
    {
      // A name can start with a digit.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { color: '$2xl-color' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { color: '#2xl' } });
      `,
      errors: [{ messageId: 'preferColorToken' }],
    },
    {
      // A capitalised key is a sub-element, so one of them is enough to say this is a
      // tasty object rather than a block map — the shape heuristic must not swallow
      // the whole object. Asserted on the `td` block, because this rule reaches a
      // plain nested object but not a sub-element out of a variable declaration.
      code: `
        import { tasty } from '@tastyle/react';
        const styles = { Icon: { color: 'red' }, td: { color: 'var(--accent-color)' } };
      `,
      output: `
        import { tasty } from '@tastyle/react';
        const styles = { Icon: { color: 'red' }, td: { color: '#accent' } };
      `,
      errors: [{ messageId: 'preferCustomPropertySyntax' }],
    },
    {
      // One recognisable style key keeps the whole object in scope.
      code: `
        import { tasty } from '@tastyle/react';
        const styles = { padding: '1x', td: { color: 'var(--accent-color)' } };
      `,
      output: `
        import { tasty } from '@tastyle/react';
        const styles = { padding: '1x', td: { color: '#accent' } };
      `,
      errors: [{ messageId: 'preferCustomPropertySyntax' }],
    },
    {
      // $x-color with opacity suffix → #x.N
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { border: '$border-color.5' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { border: '#border.5' } });
      `,
      errors: [{ messageId: 'preferColorToken' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: 'transparent' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '#clear' } });
      `,
      errors: [{ messageId: 'preferClearToken' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { color: 'currentColor' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { color: '#current' } });
      `,
      errors: [{ messageId: 'preferCurrentToken' }],
    },
    {
      // transparent as a fallback tuple member (not inside var()) is still flagged.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '(#surface, transparent)' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '(#surface, #clear)' } });
      `,
      errors: [{ messageId: 'preferClearToken' }],
    },
    {
      // Another token whose name ends the same way.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '$not-current-color' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '#not-current' } });
      `,
      errors: [{ messageId: 'preferColorToken' }],
    },
    {
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: 'var(--current-color)' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { fill: '$current-color' } });
      `,
      errors: [{ messageId: 'preferCustomPropertySyntax' }],
    },
    {
      // Multiple issues in one value: $text-color + currentColor.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { color: '$text-color currentColor' } });
      `,
      output: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { color: '#text #current' } });
      `,
      errors: [
        { messageId: 'preferColorToken' },
        { messageId: 'preferCurrentToken' },
      ],
    },
  ],
});

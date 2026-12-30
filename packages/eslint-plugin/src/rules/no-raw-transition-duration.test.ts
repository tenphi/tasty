import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './no-raw-transition-duration.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const wrap = (styles: string) => `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { ${styles} } });
      `;

// A path inside a directory whose tasty.config.json lists duration tokens. The
// file itself need not exist — only the config the loader walks up to does.
const TOKENS_FIXTURE = 'test/fixtures/duration-tokens/component.tsx';

// `$transition` shows up in every case, fixture or not: `@tastyle/core` ships a
// `tasty.config.ts` listing it and the loader reads that as the base of the
// config chain. So the rule always has at least one token to name — the advice
// is never "use a token" with no token to point at.

tester.run('no-raw-transition-duration', rule, {
  valid: [
    // No duration at all: tasty substitutes `var(--fill-transition,
    // var(--transition))`, which is the form this rule is steering toward.
    wrap(`transition: 'fill'`),
    wrap(`transition: 'theme'`),
    wrap(`transition: 'fill, radius, shadow'`),

    // Easing without a duration is explicitly supported.
    wrap(`transition: 'fill ease-in'`),
    wrap(`transition: 'radius ease-in-out'`),

    // Already a token, in either spelling.
    wrap(`transition: 'fill $transition'`),
    wrap(`transition: 'fill $fast-transition ease-in'`),
    wrap(`transition: 'fill var(--transition)'`),

    // A duration derived from a token uses the design system's timing.
    wrap(`transition: 'fill ($transition * 2)'`),
    wrap(`transition: 'fill calc(var(--transition) * 2)'`),

    // Zero explicitly disables motion. Replacing it with a token or the
    // implicit default would change that intent.
    wrap(`transition: 'fill 0'`),
    wrap(`transition: 'fill 0s'`),
    wrap(`transition: 'fill 0ms'`),
    wrap(`transition: 'fill (0ms * 2)'`),
    wrap(`transition: 'none 0.2s'`),
    wrap(`transition: 'inherit 0.2s'`),
    // The first time is the duration, and the second is the delay.
    wrap(`transition: 'fill $transition 0.1s'`),
    wrap(`transition: '0s fill 0.1s'`),

    // A CSS-wide keyword carries no duration.
    wrap(`transition: 'inherit'`),

    // Only the `transition` key is inspected — `animation` shorthand durations
    // are a different vocabulary with no token fallback.
    wrap(`animation: 'spin 0.2s linear'`),

    // A dynamic value is not a static string, so there is nothing to read.
    'import { tasty } from "@tastyle/react";\nconst d = "0.2s";\ntasty({ styles: { transition: `fill ${d}` } });',

    // React inline styles, not tasty. The variable name said `styles`; the type
    // says otherwise, and the type wins — there is no `--transition` to inherit
    // here, so the advice would be wrong.
    `
        import { tasty } from '@tastyle/react';
        const styles: { wrapper: CSSProperties } = {
          wrapper: { transition: 'background-color 0.2s' },
        };
      `,
    // A transition prop on another component does not prove Tasty semantics.
    `const Button = (props) => null; <Button transition="fill 0.2s" />;`,
    `import { tasty } from '@tastyle/react'; const Button = tasty({ styles: {} });
      function Other(Button) { return <Button transition="fill 0.2s" />; }`,
  ],
  invalid: [
    {
      code: wrap(`transition: 'fill 0.2s'`),
      errors: [
        {
          messageId: 'rawTransitionDuration',
          suggestions: [
            {
              messageId: 'useDurationToken',
              data: { duration: '0.2s', token: '$transition' },
              output: wrap(`transition: 'fill $transition'`),
            },
            {
              messageId: 'useDefaultDuration',
              output: wrap(`transition: 'fill'`),
            },
          ],
        },
      ],
    },
    {
      code: wrap(`transition: '##theme 200ms'`),
      errors: [
        {
          messageId: 'rawTransitionDuration',
          data: {
            duration: '200ms',
            available: ' ($transition)',
            orOmit:
              ', or omit it to inherit $theme-color-transition (falling back to $transition)',
          },
          suggestions: [
            {
              messageId: 'useDurationToken',
              output: wrap(`transition: '##theme $transition'`),
            },
            {
              messageId: 'useDefaultDuration',
              output: wrap(`transition: '##theme'`),
            },
          ],
        },
      ],
    },
    {
      code: wrap(`transition: 'theme 200ms'`),
      errors: [
        {
          messageId: 'rawTransitionDuration',
          suggestions: [
            {
              messageId: 'useDurationToken',
              data: { duration: '200ms', token: '$transition' },
              output: wrap(`transition: 'theme $transition'`),
            },
            {
              messageId: 'useDefaultDuration',
              output: wrap(`transition: 'theme'`),
            },
          ],
        },
      ],
    },
    {
      // A comment doesn't hide what follows it.
      code: wrap(`transition: 'fill $transition, /* slow */ border 200ms'`),
      errors: [
        {
          messageId: 'rawTransitionDuration',
          suggestions: [
            {
              messageId: 'useDurationToken',
              output: wrap(
                `transition: 'fill $transition, /* slow */ border $transition'`,
              ),
            },
            {
              messageId: 'useDefaultDuration',
              output: wrap(`transition: 'fill $transition, /* slow */ border'`),
            },
          ],
        },
      ],
    },
    {
      // Removal takes the separating whitespace with it, so the easing does not
      // end up double-spaced.
      code: wrap(`transition: 'fill 0.2s ease-in'`),
      errors: [
        {
          messageId: 'rawTransitionDuration',
          suggestions: [
            {
              messageId: 'useDurationToken',
              data: { duration: '0.2s', token: '$transition' },
              output: wrap(`transition: 'fill $transition ease-in'`),
            },
            {
              messageId: 'useDefaultDuration',
              output: wrap(`transition: 'fill ease-in'`),
            },
          ],
        },
      ],
    },
    // The duration is the first time, wherever it stands.
    ...[
      ['fill ease-in 0.2s', 'fill ease-in $transition', 'fill ease-in'],
      ['0.2s fill', '$transition fill', 'fill'],
      [
        'fill cubic-bezier(0.4, 0, 0.2, 1) 0.2s, radius',
        'fill cubic-bezier(0.4, 0, 0.2, 1) $transition, radius',
        'fill cubic-bezier(0.4, 0, 0.2, 1), radius',
      ],
    ].map(([value, withToken, withDefault]) => ({
      code: wrap(`transition: '${value}'`),
      errors: [
        {
          messageId: 'rawTransitionDuration' as const,
          suggestions: [
            {
              messageId: 'useDurationToken' as const,
              output: wrap(`transition: '${withToken}'`),
            },
            {
              messageId: 'useDefaultDuration' as const,
              output: wrap(`transition: '${withDefault}'`),
            },
          ],
        },
      ],
    })),
    {
      // Without the duration, the delay would be one.
      code: wrap(`transition: 'fill 0.2s 0.1s'`),
      errors: [
        {
          messageId: 'rawTransitionDuration',
          data: { duration: '0.2s', available: ' ($transition)', orOmit: '' },
          suggestions: [
            {
              messageId: 'useDurationToken',
              output: wrap(`transition: 'fill $transition 0.1s'`),
            },
          ],
        },
      ],
    },
    {
      // Raw time inside an arithmetic expression is still a magic duration.
      // There is no safe one-click replacement for the entire expression.
      code: wrap(`transition: 'fill (0.2s * 2)'`),
      errors: [{ messageId: 'rawTransitionDurationExpression' }],
    },
    {
      code: wrap(`transition: 'fill calc(200ms * 2)'`),
      errors: [{ messageId: 'rawTransitionDurationExpression' }],
    },
    {
      // Commas inside easing functions must not split the next transition.
      code: wrap(
        `transition: 'fill cubic-bezier(0.4, 0, 0.2, 1) $slow, radius 0.3s'`,
      ),
      errors: [
        {
          messageId: 'rawTransitionDuration',
          suggestions: [
            {
              messageId: 'useDurationToken',
              output: wrap(
                `transition: 'fill cubic-bezier(0.4, 0, 0.2, 1) $slow, radius $transition'`,
              ),
            },
            {
              messageId: 'useDefaultDuration',
              output: wrap(
                `transition: 'fill cubic-bezier(0.4, 0, 0.2, 1) $slow, radius'`,
              ),
            },
          ],
        },
      ],
    },
    {
      code: `import { tasty as styled } from '@tastyle/react';
        const Button = styled({ styles: {} });
        <Button transition="fill 0.2s" />;`,
      errors: [
        {
          messageId: 'rawTransitionDuration',
          suggestions: [
            {
              messageId: 'useDurationToken',
              output: `import { tasty as styled } from '@tastyle/react';
        const Button = styled({ styles: {} });
        <Button transition="fill $transition" />;`,
            },
            {
              messageId: 'useDefaultDuration',
              output: `import { tasty as styled } from '@tastyle/react';
        const Button = styled({ styles: {} });
        <Button transition="fill" />;`,
            },
          ],
        },
      ],
    },
    {
      code: `import { tasty } from '@tastyle/react';
        const Button = tasty({ styles: {} });
        <Button transition={'fill 200ms'} />;`,
      errors: [
        {
          messageId: 'rawTransitionDuration',
          suggestions: [
            {
              messageId: 'useDurationToken',
              output: `import { tasty } from '@tastyle/react';
        const Button = tasty({ styles: {} });
        <Button transition={'fill $transition'} />;`,
            },
            {
              messageId: 'useDefaultDuration',
              output: `import { tasty } from '@tastyle/react';
        const Button = tasty({ styles: {} });
        <Button transition={'fill'} />;`,
            },
          ],
        },
      ],
    },
    {
      code: `import { tasty } from '@tastyle/react';
        function App() { return <Button transition="fill 200ms" />; }
        const Button = tasty({ styles: {} });`,
      errors: [
        {
          messageId: 'rawTransitionDuration',
          suggestions: [
            {
              messageId: 'useDurationToken',
              output: `import { tasty } from '@tastyle/react';
        function App() { return <Button transition="fill $transition" />; }
        const Button = tasty({ styles: {} });`,
            },
            {
              messageId: 'useDefaultDuration',
              output: `import { tasty } from '@tastyle/react';
        function App() { return <Button transition="fill" />; }
        const Button = tasty({ styles: {} });`,
            },
          ],
        },
      ],
    },
    {
      // One report per comma group, each with its own offsets.
      code: wrap(`transition: 'fill 0.2s, radius 0.3s'`),
      errors: [
        {
          messageId: 'rawTransitionDuration',
          suggestions: [
            {
              messageId: 'useDurationToken',
              data: { duration: '0.2s', token: '$transition' },
              output: wrap(`transition: 'fill $transition, radius 0.3s'`),
            },
            {
              messageId: 'useDefaultDuration',
              output: wrap(`transition: 'fill, radius 0.3s'`),
            },
          ],
        },
        {
          messageId: 'rawTransitionDuration',
          suggestions: [
            {
              messageId: 'useDurationToken',
              data: { duration: '0.3s', token: '$transition' },
              output: wrap(`transition: 'fill 0.2s, radius $transition'`),
            },
            {
              messageId: 'useDefaultDuration',
              output: wrap(`transition: 'fill 0.2s, radius'`),
            },
          ],
        },
      ],
    },
    {
      // Custom-property references also use a per-name timing token.
      code: wrap(`transition: '$$custom-prop 0.3s'`),
      errors: [
        {
          messageId: 'rawTransitionDuration',
          data: {
            duration: '0.3s',
            available: ' ($transition)',
            orOmit:
              ', or omit it to inherit $custom-prop-transition (falling back to $transition)',
          },
          suggestions: [
            {
              messageId: 'useDurationToken',
              data: { duration: '0.3s', token: '$transition' },
              output: wrap(`transition: '$$custom-prop $transition'`),
            },
            {
              messageId: 'useDefaultDuration',
              output: wrap(`transition: '$$custom-prop'`),
            },
          ],
        },
      ],
    },
    {
      // Tasty reads the token of the CSS name.
      code: wrap(`transition: 'maxHeight 0.3s'`),
      errors: [
        {
          messageId: 'rawTransitionDuration',
          data: {
            duration: '0.3s',
            available: ' ($transition)',
            orOmit:
              ', or omit it to inherit $max-height-transition (falling back to $transition)',
          },
          suggestions: [
            {
              messageId: 'useDurationToken',
              output: wrap(`transition: 'maxHeight $transition'`),
            },
            {
              messageId: 'useDefaultDuration',
              output: wrap(`transition: 'maxHeight'`),
            },
          ],
        },
      ],
    },
    {
      // A state map inherits the outer property's parsing.
      code: wrap(`transition: { _: 'fill 0.2s', hovered: 'fill 0.1s' }`),
      errors: [
        {
          messageId: 'rawTransitionDuration',
          suggestions: [
            {
              messageId: 'useDurationToken',
              data: { duration: '0.2s', token: '$transition' },
              output: wrap(
                `transition: { _: 'fill $transition', hovered: 'fill 0.1s' }`,
              ),
            },
            {
              messageId: 'useDefaultDuration',
              output: wrap(`transition: { _: 'fill', hovered: 'fill 0.1s' }`),
            },
          ],
        },
        {
          messageId: 'rawTransitionDuration',
          suggestions: [
            {
              messageId: 'useDurationToken',
              data: { duration: '0.1s', token: '$transition' },
              output: wrap(
                `transition: { _: 'fill 0.2s', hovered: 'fill $transition' }`,
              ),
            },
            {
              messageId: 'useDefaultDuration',
              output: wrap(`transition: { _: 'fill 0.2s', hovered: 'fill' }`),
            },
          ],
        },
      ],
    },
    {
      // A sub-element is a style object in its own right.
      code: wrap(`Icon: { transition: 'fill 0.2s' }`),
      errors: [
        {
          messageId: 'rawTransitionDuration',
          suggestions: [
            {
              messageId: 'useDurationToken',
              data: { duration: '0.2s', token: '$transition' },
              output: wrap(`Icon: { transition: 'fill $transition' }`),
            },
            {
              messageId: 'useDefaultDuration',
              output: wrap(`Icon: { transition: 'fill' }`),
            },
          ],
        },
      ],
    },
    {
      // So is a variant.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ variants: { big: { transition: 'fill 0.2s' } } });
      `,
      errors: [
        {
          messageId: 'rawTransitionDuration',
          suggestions: [
            {
              messageId: 'useDurationToken',
              data: { duration: '0.2s', token: '$transition' },
              output: `
        import { tasty } from '@tastyle/react';
        tasty({ variants: { big: { transition: 'fill $transition' } } });
      `,
            },
            {
              messageId: 'useDefaultDuration',
              output: `
        import { tasty } from '@tastyle/react';
        tasty({ variants: { big: { transition: 'fill' } } });
      `,
            },
          ],
        },
      ],
    },
    {
      code: `import { useStyles } from '@tastyle/react';
        useStyles({ transition: 'fill 200ms' });`,
      errors: [
        {
          messageId: 'rawTransitionDuration',
          suggestions: [
            {
              messageId: 'useDurationToken',
              output: `import { useStyles } from '@tastyle/react';
        useStyles({ transition: 'fill $transition' });`,
            },
            {
              messageId: 'useDefaultDuration',
              output: `import { useStyles } from '@tastyle/react';
        useStyles({ transition: 'fill' });`,
            },
          ],
        },
      ],
    },
    {
      // Unit case is not significant.
      code: wrap(`transition: 'fill 0.2S'`),
      errors: [
        {
          messageId: 'rawTransitionDuration',
          data: {
            duration: '0.2S',
            available: ' ($transition)',
            orOmit:
              ', or omit it to inherit $fill-transition (falling back to $transition)',
          },
          suggestions: [
            {
              messageId: 'useDurationToken',
              data: { duration: '0.2S', token: '$transition' },
              output: wrap(`transition: 'fill $transition'`),
            },
            {
              messageId: 'useDefaultDuration',
              output: wrap(`transition: 'fill'`),
            },
          ],
        },
      ],
    },
    {
      // An escape means the raw text and the cooked value have different
      // offsets, so no edit can be placed safely. The report still stands —
      // it just carries no suggestion, rather than a mis-aimed one.
      code: `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { transition: 'fill\\u00200.2s' } });
      `,
      errors: [{ messageId: 'rawTransitionDuration', suggestions: [] }],
    },
    {
      // With duration tokens in the project config, each is offered as a
      // suggestion ahead of removal — naming the project's own duration is
      // better advice than deleting the author's intent. `$gap` and `#primary`
      // are in the same list and correctly excluded.
      filename: TOKENS_FIXTURE,
      code: wrap(`transition: 'fill 0.2s'`),
      errors: [
        {
          messageId: 'rawTransitionDuration',
          data: {
            duration: '0.2s',
            available: ' ($transition, $fast-transition, $modal-duration)',
            orOmit:
              ', or omit it to inherit $fill-transition (falling back to $transition)',
          },
          suggestions: [
            {
              messageId: 'useDurationToken',
              data: { duration: '0.2s', token: '$transition' },
              output: wrap(`transition: 'fill $transition'`),
            },
            {
              messageId: 'useDurationToken',
              data: { duration: '0.2s', token: '$fast-transition' },
              output: wrap(`transition: 'fill $fast-transition'`),
            },
            {
              messageId: 'useDurationToken',
              data: { duration: '0.2s', token: '$modal-duration' },
              output: wrap(`transition: 'fill $modal-duration'`),
            },
            {
              messageId: 'useDefaultDuration',
              output: wrap(`transition: 'fill'`),
            },
          ],
        },
      ],
    },
  ],
});

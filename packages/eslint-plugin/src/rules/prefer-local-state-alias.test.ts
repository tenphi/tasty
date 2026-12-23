import { resolve } from 'node:path';
import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './prefer-local-state-alias.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

// `states` there lists `@mobile`.
const withStates = resolve('test/fixtures/style-functions/component.ts');

const error = (name: string, alias: string, line?: number) => ({
  messageId: 'preferLocalStateAlias' as const,
  data: { name, alias },
  ...(line === undefined ? {} : { line }),
});

tester.run('prefer-local-state-alias', rule, {
  valid: [
    // Exported: other modules may use it.
    `
      import { tasty } from '@tastyle/react';
      export const MOVING = 'clear-text & .resizing';
      tasty({ styles: { fill: { '': false, [MOVING]: '#surface' } } });
    `,
    `
      import { tasty } from '@tastyle/react';
      const MOVING = 'clear-text & .resizing';
      tasty({ styles: { fill: { '': false, [MOVING]: '#surface' } } });
      export { MOVING };
    `,
    // Also used outside state keys: as a prop, a value, in a type.
    `
      import { tasty } from '@tastyle/react';
      const COMPACT = '@(header, w < 888px)';
      const Tools = tasty({ styles: { display: { '': 'flex', [COMPACT]: 'contents' } } });
      const view = <Button collapseState={COMPACT} />;
    `,
    `
      import { tasty } from '@tastyle/react';
      const MOVING = 'clear-text & .resizing';
      tasty({ styles: { fill: { '': false, [MOVING]: '#surface' }, $label: MOVING } });
    `,
    `
      import { tasty } from '@tastyle/react';
      const MOVING = 'clear-text & .resizing';
      type Moving = typeof MOVING;
      tasty({ styles: { fill: { '': false, [MOVING]: '#surface' } } });
    `,
    // Shared by two components, or by styles and a variant: each would need
    // its own copy of the alias.
    `
      import { tasty } from '@tastyle/react';
      const COMPACT = '@(header, w < 888px)';
      const Grid = tasty({ styles: { gap: { '': '2x', [COMPACT]: '1x' } } });
      const Tools = tasty({ styles: { display: { '': 'flex', [COMPACT]: 'contents' } } });
    `,
    `
      import { tasty } from '@tastyle/react';
      const LIT = 'hovered & .on';
      tasty({
        styles: { fill: { '': '#white', [LIT]: '#purple' } },
        variants: { danger: { fill: { '': '#white', [LIT]: '#danger' } } },
      });
    `,
    `
      import { mergeStyles } from '@tastyle/react';
      const LIT = 'hovered & .on';
      mergeStyles({ fill: { '': '#white', [LIT]: '#purple' } }, { color: { '': '#dark', [LIT]: '#white' } });
    `,
    // Not a plain string.
    `
      import { tasty } from '@tastyle/react';
      const COMPACT = '@(header, w < 888px)';
      export const Tools = tasty({ styles: { display: { '': 'flex', [COMPACT]: 'contents' } } });
      const WITH_SWITCH = \`center & \${COMPACT}\`;
      const Grid = tasty({ styles: { gap: { '': '2x', [WITH_SWITCH]: '1x' } } });
    `,
    `
      import { tasty } from '@tastyle/react';
      const LEVEL = 2;
      const STATE = getState();
      tasty({ styles: { fill: { '': '#white', [LEVEL]: '#purple', [STATE]: '#dark' } } });
    `,
    // Not a const.
    `
      import { tasty } from '@tastyle/react';
      let LIT = 'hovered & .on';
      tasty({ styles: { fill: { '': '#white', [LIT]: '#purple' } } });
    `,
    `
      import { tasty } from '@tastyle/react';
      import { LIT } from './states';
      tasty({ styles: { fill: { '': '#white', [LIT]: '#purple' } } });
    `,
    // No value an alias could hold.
    `
      import { tasty } from '@tastyle/react';
      const DEFAULT = '';
      const FLOOR = '_';
      tasty({ styles: { fill: { [DEFAULT]: '#white', [FLOOR]: '#dark', hovered: '#purple' } } });
    `,
    // Not used at all.
    `
      import { tasty } from '@tastyle/react';
      const LIT = 'hovered & .on';
      tasty({ styles: { fill: '#white' } });
    `,
    // A computed key outside a state map: a property name, a sub-element.
    `
      import { tasty } from '@tastyle/react';
      const PROP = 'fill';
      tasty({ styles: { [PROP]: '#white' } });
    `,
    `
      import { tasty } from '@tastyle/react';
      const PROP = 'fill';
      const FRAME = '50%';
      tasty({
        styles: {
          Title: { [PROP]: '#white' },
          '@keyframes': { pulse: { '0%': { opacity: 1 }, [FRAME]: { opacity: 0.5 } } },
        },
      });
    `,
    // Objects the plugin does not read as styles.
    `
      import { tasty } from '@tastyle/react';
      const NARROW = '@(editor, w < 400px)';
      const ROW_COLUMNS = { '': '1fr 1fr', [NARROW]: '1fr' };
      const view = <Grid columns={ROW_COLUMNS} />;
    `,
    `
      import { tasty } from 'unrelated';
      const LIT = 'hovered & .on';
      tasty({ styles: { fill: { '': '#white', [LIT]: '#purple' } } });
    `,
    `
      const LIT = 'hovered & .on';
      const lookup = { fill: { '': 1, [LIT]: 2 } };
    `,
    // An interpolation the alias could not replace as it is: '|' binds
    // tighter than '&', and '!' tighter than both. The rule does not look
    // inside functions or attribute values.
    `
      import { tasty } from '@tastyle/react';
      const LIT = 'hovered & .on';
      tasty({ styles: { fill: { '': '#white', [\`\${LIT} | focused\`]: '#purple' } } });
    `,
    `
      import { tasty } from '@tastyle/react';
      const LIT = 'hovered & .on';
      tasty({ styles: { fill: { '': '#white', [\`!\${LIT}\`]: '#purple' } } });
    `,
    `
      import { tasty } from '@tastyle/react';
      const EDGE = '[data-edge="top"]';
      tasty({ styles: { fill: { '': '#white', [\`:has(> \${EDGE})\`]: '#purple' } } });
    `,
    `
      import { tasty } from '@tastyle/react';
      const DARK = 'theme=dark';
      tasty({ styles: { fill: { '': '#white', [\`@root(\${DARK})\`]: '#purple' } } });
    `,
    `
      import { tasty } from '@tastyle/react';
      const NAME = 'large';
      tasty({ styles: { fill: { '': '#white', [\`[data-size="\${NAME}"]\`]: '#purple' } } });
    `,
    // One use the alias can't take blocks the others.
    `
      import { tasty } from '@tastyle/react';
      const LIT = 'hovered & .on';
      tasty({ styles: { fill: { '': '#white', [LIT]: '#purple', [\`\${LIT} | focused\`]: '#dark' } } });
    `,
    // An interpolation next to other terms, without its own parentheses, is
    // left alone even when it holds one term.
    `
      import { tasty } from '@tastyle/react';
      const NARROW = '@(card, w < 480px)';
      tasty({ styles: { gap: { '': '2x', [\`\${NARROW} & !compact\`]: '1x' } } });
    `,
    // Glued to other text, an interpolation is part of a token.
    `
      import { tasty } from '@tastyle/react';
      const SIZE = 'large';
      const CLS = 'on';
      const KEY = 'size=';
      const VAL = 'large';
      tasty({ styles: { fill: { '': '#white', [\`size=\${SIZE}\`]: '#purple', [\`.\${CLS}\`]: '#dark', [\`\${KEY}\${VAL}\`]: '#black' } } });
    `,
    // A nested selector's block holds properties, not states.
    `
      import { tasty } from '@tastyle/react';
      const PROP = 'fill';
      tasty({ styles: { '&::before': { [PROP]: '#white', color: '#dark' } } });
    `,
    // Not a style object: an unannotated SCREAMING_CASE constant.
    `
      import { tasty } from '@tastyle/react';
      const LIT = 'hovered & .on';
      const ROW_STYLES = { fill: { '': '#white', [LIT]: '#dark' } };
      tasty({ styles: ROW_STYLES });
    `,
    // A parameter is not a constant of this module.
    `
      import { tasty } from '@tastyle/react';
      function row(LIT) {
        return tasty({ styles: { fill: { '': '#white', [LIT]: '#dark' } } });
      }
    `,
  ],
  invalid: [
    // The case that started it: three state maps of one tasty() call.
    {
      code: `
        import { tasty } from '@tastyle/react';
        const CLEAR_TEXT_MOVING = 'clear-text & (.react-draggable-dragging | .resizing)';
        const ChartWidgetContainer = tasty({
          styles: {
            height: '100%',
            radius: { '': '0.5r', [CLEAR_TEXT_MOVING]: '$widget-host-radius' },
            fill: { '': false, [CLEAR_TEXT_MOVING]: '#user-widget-bg' },
            shadow: { '': false, [CLEAR_TEXT_MOVING]: '$dialog-shadow' },
          },
        });
      `,
      errors: [
        {
          ...error('CLEAR_TEXT_MOVING', '@clear-text-moving', 3),
          column: 15,
        },
      ],
    },
    // camelCase names, `as const`, `satisfies`, and a template literal with no
    // interpolation.
    {
      code: `
        import { tasty } from '@tastyle/react';
        const clearTextMoving = 'clear-text & .resizing' as const;
        const litEdge = \`hovered & .on\`;
        const PRESSED = 'pressed & .on' satisfies string;
        tasty({ styles: { fill: { '': false, [clearTextMoving]: '#surface', [litEdge]: '#purple', [PRESSED]: '#dark' } } });
      `,
      errors: [
        error('clearTextMoving', '@clear-text-moving'),
        error('litEdge', '@lit-edge'),
        error('PRESSED', '@pressed'),
      ],
    },
    // Template keys whose interpolations sit in their own parentheses, in a
    // constant typed as Styles.
    {
      code: `
        import type { Styles } from '@tastyle/react';
        const TOP_EDGE_LIT = 'resizing-top | :has(> [data-edge="top"]:hover)';
        const LEFT_EDGE_LIT = 'resizing-left | :has(> [data-edge="left"]:hover)';
        const WINDOW_STYLES: Styles = {
          border: {
            '': '#border',
            [TOP_EDGE_LIT]: '#border, top #primary',
            [LEFT_EDGE_LIT]: '#border, left #primary',
            [\`(\${TOP_EDGE_LIT}) & (\${LEFT_EDGE_LIT})\`]: '#border, top left #primary',
          },
        };
      `,
      errors: [
        error('TOP_EDGE_LIT', '@top-edge-lit', 3),
        error('LEFT_EDGE_LIT', '@left-edge-lit', 4),
      ],
    },
    // A whole key is one unit.
    {
      code: `
        import { tasty } from '@tastyle/react';
        const LIT = 'hovered & .on';
        tasty({ styles: { fill: { '': '#white', [\`\${LIT}\`]: '#purple' } } });
      `,
      errors: [error('LIT', '@lit')],
    },
    // Sub-elements see their root's aliases.
    {
      code: `
        import { tasty } from '@tastyle/react';
        const LIT = 'hovered & .on';
        tasty({
          styles: {
            fill: { '': '#white', [LIT]: '#purple' },
            Title: { color: { '': '#dark', [LIT]: '#white' } },
          },
        });
      `,
      errors: [error('LIT', '@lit')],
    },
    // A render-scope constant in a styles prop, and in useGlobalStyles().
    {
      code: `
        import { tasty, useGlobalStyles } from '@tastyle/react';
        const Box = tasty({ styles: { fill: '#white' } });
        function Card() {
          const LIT = 'hovered & .on';
          useGlobalStyles('.card', { fill: { '': '#white', [GLOBAL_LIT]: '#purple' } });
          return <Box styles={{ fill: { '': '#white', [LIT]: '#purple' } }} />;
        }
        const GLOBAL_LIT = 'pressed';
      `,
      errors: [error('LIT', '@lit', 5), error('GLOBAL_LIT', '@global-lit', 9)],
    },
    // A name already taken is numbered: a local alias in view, a built-in.
    {
      code: `
        import { tasty } from '@tastyle/react';
        const LIT = 'hovered & .on';
        const MEDIA = 'printing';
        tasty({
          styles: {
            '@lit': 'pressed',
            fill: { '': '#white', [LIT]: '#purple', '@lit': '#dark', [MEDIA]: '#black' },
          },
        });
      `,
      errors: [error('LIT', '@lit-2'), error('MEDIA', '@media-2')],
    },
    // ...and an alias from the config's `states`.
    {
      code: `
        import { tasty } from '@tastyle/react';
        const MOBILE = 'narrow & !wide';
        tasty({ styles: { fill: { '': '#white', [MOBILE]: '#purple' } } });
      `,
      filename: withStates,
      errors: [error('MOBILE', '@mobile-2')],
    },
    // ...an alias of the component's styles or of a variant, which merge
    // with the styles that use the constant.
    {
      code: `
        import { tasty } from '@tastyle/react';
        const LIT = 'hovered & .on';
        const BASE_LIT = 'focused & .on';
        tasty({
          styles: {
            '@lit': 'disabled',
            fill: { '': '#white', '@lit': '#grey', [BASE_LIT]: '#purple' },
          },
          variants: {
            danger: { '@base-lit': 'checked', color: { '': '#dark', [LIT]: '#danger' } },
          },
        });
      `,
      errors: [error('LIT', '@lit-2'), error('BASE_LIT', '@base-lit-2')],
    },
    // ...any '@name' written in the file: a spread base's alias, a global
    // alias used without a config, the constant's own value. And two
    // constants never get the same name.
    {
      code: `
        import { tasty } from '@tastyle/react';
        const BASE = { '@lit': 'pressed', color: { '': '#a', '@lit': '#b' } };
        const LIT = 'hovered & .on';
        const X = '@x & hovered';
        const LIT_ON = 'hovered & .on';
        const litOn = 'pressed & .on';
        const MOBILE = 'narrow & !wide';
        tasty({
          styles: {
            ...BASE,
            padding: { '': '2x', '@mobile': '1x', [MOBILE]: '0' },
            fill: { '': '#white', [LIT]: '#purple', [X]: '#dark', [LIT_ON]: '#grey', [litOn]: '#black' },
          },
        });
      `,
      errors: [
        error('LIT', '@lit-2', 4),
        error('X', '@x-2', 5),
        error('LIT_ON', '@lit-on', 6),
        error('litOn', '@lit-on-2', 7),
        error('MOBILE', '@mobile-2', 8),
      ],
    },
  ],
});

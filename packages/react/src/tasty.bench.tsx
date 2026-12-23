import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { test } from 'vitest';

import { clearPipelineCache } from '@tastyle/core/src/pipeline';
import { clearConditionCache } from '@tastyle/core/src/pipeline/materialize';
import { clearParseCache } from '@tastyle/core/src/pipeline/parseStateKey';
import { clearSimplifyCache } from '@tastyle/core/src/pipeline/simplify';
import type { Styles } from '@tastyle/core/src/styles/types';
import {
  registerPropHandler,
  resetPropHandlers,
} from '@tastyle/core/src/prop-handlers';
import {
  registerBaseStyleProps,
  resetBaseStyleProps,
} from '@tastyle/core/src/styles/base-props';
import { tasty } from './tasty';
import { mergeStyles } from '@tastyle/core/src/utils/merge-styles';
import { getGlobalParser } from '@tastyle/core/src/utils/styles';

function clearAllCaches() {
  clearPipelineCache();
  clearParseCache();
  clearConditionCache();
  clearSimplifyCache();
  getGlobalParser().clearCache();
}

// ============================================================================
// Factory benchmarks — measuring tasty() component creation
// ============================================================================

test('tasty() factory', async ({ bench }) => {
  const BaseComponent = tasty({
    as: 'div',
    styles: { display: 'block' },
  });

  await bench.compare(
    bench('simple element', () => {
      tasty({
        as: 'div',
        styles: {
          display: 'flex',
          padding: '2x',
          gap: '1x',
          fill: '#surface',
        },
      });
    }),

    bench('element with state maps', () => {
      tasty({
        as: 'button',
        styles: {
          padding: '2x 4x',
          fill: {
            '': '#primary',
            ':hover': '#primary-text',
            disabled: '#muted',
          },
          color: {
            '': '#white',
            disabled: '#muted-text',
          },
          border: {
            '': '1bw solid #border',
            '@media (width < 768px)': 'none',
          },
          radius: '1r',
        },
      });
    }),

    bench('element with variants', () => {
      tasty({
        as: 'button',
        styles: {
          padding: '2x 4x',
          border: '1bw solid #border',
          radius: '1r',
        },
        variants: {
          primary: {
            fill: '#primary',
            color: '#white',
          },
          secondary: {
            fill: '#surface',
            color: '#text',
          },
          danger: {
            fill: '#danger',
            color: '#white',
          },
        },
      });
    }),

    bench('element with sub-elements', () => {
      tasty({
        as: 'div',
        styles: {
          display: 'flex',
          gap: '2x',
          Icon: { color: '#primary', width: '20px' },
          Label: { fontWeight: 'bold' },
          Description: { color: '#text-soft', fontSize: '12px' },
        },
        elements: {
          Icon: 'span',
          Label: 'span',
          Description: 'p',
        },
      });
    }),

    bench('wrapping existing component', () => {
      tasty(BaseComponent, {
        styles: {
          padding: '2x',
          fill: '#surface',
          border: '1bw solid #border',
        },
      });
    }),
  );
});

// ============================================================================
// Render benchmarks — measuring component rendering
// ============================================================================

const SimpleDiv = tasty({
  styles: {
    display: 'flex',
    flow: 'column',
    padding: '2x',
    gap: '1x',
    fill: '#surface',
  },
});

const ButtonWithStates = tasty({
  as: 'button',
  styles: {
    padding: '2x 4x',
    fill: {
      '': '#primary',
      ':hover': '#primary-text',
      disabled: '#muted',
    },
    color: {
      '': '#white',
      disabled: '#muted-text',
    },
    border: '1bw solid #border',
    radius: '1r',
  },
});

const CardWithVariants = tasty({
  styles: {
    padding: '4x',
    border: '1bw solid #border',
    radius: '1r',
  },
  variants: {
    default: { fill: '#surface', color: '#text' },
    primary: { fill: '#primary', color: '#white' },
    danger: { fill: '#danger', color: '#white' },
  },
});

const WithStyleProps = tasty({
  styleProps: ['padding', 'fill', 'radius', 'border'] as const,
  styles: {
    display: 'flex',
    padding: '2x',
  },
});

const WithModProps = tasty({
  modProps: {
    isActive: Boolean,
    size: ['small', 'medium', 'large'] as const,
  },
  styles: {
    fill: { '': '#surface', isActive: '#primary' },
    padding: { '': '2x', 'size=large': '4x' },
  },
});

// Pre-warm caches for cached benchmarks
render(createElement(SimpleDiv));
cleanup();
render(createElement(ButtonWithStates));
cleanup();

const POOL_SIZE = 2000;
let idx = 0;

function makeStyleOverridePool(n: number): Styles[] {
  return Array.from({ length: n }, (_, i) => ({
    padding: `${i}px`,
    fill: `#color-${i}`,
    border: `${(i % 4) + 1}bw solid #border-${i}`,
  }));
}

const styleOverridePool = makeStyleOverridePool(POOL_SIZE);

test('tasty component render', async ({ bench }) => {
  await bench.compare(
    bench('simple element (cached)', () => {
      const { unmount } = render(createElement(SimpleDiv));
      unmount();
      cleanup();
    }),

    bench('element with state maps (cached)', () => {
      const { unmount } = render(createElement(ButtonWithStates));
      unmount();
      cleanup();
    }),

    bench('element with mods', () => {
      const { unmount } = render(
        createElement(SimpleDiv, { mods: { active: true, size: 'large' } }),
      );
      unmount();
      cleanup();
    }),

    bench('element with tokens', () => {
      const { unmount } = render(
        createElement(SimpleDiv, {
          tokens: { $spacing: '2x', '#accent': '#purple' },
        }),
      );
      unmount();
      cleanup();
    }),

    bench(
      'element with style overrides (cold)',
      {
        beforeAll() {
          clearAllCaches();
          idx = 0;
        },
      },
      () => {
        const { unmount } = render(
          createElement(SimpleDiv, {
            styles: styleOverridePool[idx++ % POOL_SIZE],
          }),
        );
        unmount();
        cleanup();
      },
    ),

    bench('element with variant', () => {
      const { unmount } = render(
        createElement(CardWithVariants, { variant: 'primary' }),
      );
      unmount();
      cleanup();
    }),

    bench('element with styleProps', () => {
      const { unmount } = render(
        createElement(WithStyleProps, {
          padding: '4x',
          fill: '#white',
          radius: '2r',
        }),
      );
      unmount();
      cleanup();
    }),

    bench('element with modProps', () => {
      const { unmount } = render(
        createElement(WithModProps, { isActive: true, size: 'large' }),
      );
      unmount();
      cleanup();
    }),
  );
});

// ============================================================================
// Prop handler benchmarks — the registry is consulted on every render, so the
// empty-registry case is the one that must stay free.
// ============================================================================

const PlainBox = tasty({ as: 'div', styles: { padding: '2x' } });

const GLAZE_STYLES = new Map<string, Styles>();

/**
 * Memoized per input value, which is the guidance in
 * packages/tastyle/docs/plugins.md: a reference-stable styles object lets the
 * cache key's WeakMap hit instead of re-serializing on every render.
 */
function glazeStyles(value: string): Styles {
  let styles = GLAZE_STYLES.get(value);

  if (!styles) {
    styles = Object.freeze({
      '#glaze-bg': `#${value}.10`,
      fill: '#glaze-bg',
    }) as Styles;
    GLAZE_STYLES.set(value, styles);
  }

  return styles;
}

test('propHandlers', async ({ bench }) => {
  await bench.compare(
    bench('no handlers registered (fast path)', () => {
      resetPropHandlers();
      const { unmount } = render(createElement(PlainBox));
      unmount();
      cleanup();
    }),

    bench('one handler, trigger prop absent', () => {
      resetPropHandlers();
      registerPropHandler('glaze', (props) => props);
      const { unmount } = render(createElement(PlainBox));
      unmount();
      cleanup();
    }),

    bench('one handler, trigger present — memoized styles', () => {
      resetPropHandlers();
      registerPropHandler('glaze', (props) => {
        const { glaze, ...rest } = props;
        if (!glaze) return rest;
        return {
          ...rest,
          styles: mergeStyles(
            glazeStyles(String(glaze)),
            rest.styles as Styles,
          ),
        };
      });
      const { unmount } = render(
        createElement(PlainBox, { glaze: 'purple' } as never),
      );
      unmount();
      cleanup();
    }),

    bench('one handler, trigger present — fresh styles each render', () => {
      resetPropHandlers();
      registerPropHandler('glaze', (props) => {
        const { glaze, ...rest } = props;
        if (!glaze) return rest;
        return {
          ...rest,
          styles: mergeStyles(
            { '#glaze-bg': `#${String(glaze)}.10`, fill: '#glaze-bg' },
            rest.styles as Styles,
          ),
        };
      });
      const { unmount } = render(
        createElement(PlainBox, { glaze: 'purple' } as never),
      );
      unmount();
      cleanup();
    }),

    bench('three chained handlers, all trigger', () => {
      resetPropHandlers();
      for (const key of ['a', 'b', 'c']) {
        registerPropHandler(key, ['*', (props) => props]);
      }
      const { unmount } = render(createElement(PlainBox));
      unmount();
      cleanup();
    }),
  );
});

test('baseStyleProps', async ({ bench }) => {
  await bench.compare(
    bench('none registered', () => {
      resetBaseStyleProps();
      const { unmount } = render(createElement(PlainBox));
      unmount();
      cleanup();
    }),

    bench('eight promoted, none passed', () => {
      resetBaseStyleProps();
      registerBaseStyleProps([
        'radius',
        'shadow',
        'border',
        'outline',
        'fill',
        'color',
        'width',
        'height',
      ]);
      const { unmount } = render(createElement(PlainBox));
      unmount();
      cleanup();
    }),
  );
});

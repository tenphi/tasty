// The types suggest `_` and `__` as state keys, and reject the `''` of Tasty 3
// wherever a state map can be.
import {
  configure,
  mergeStyles,
  tasty,
  useGlobalStyles,
  useKeyframes,
  useStyles,
} from '../src/index';
import type { RecipeStyles, StylePropValue, Styles } from '../src/index';

declare const breakpoint: number;
declare const state: string;
declare const byState: Record<string, string>;

const Box = tasty({ styles: { padding: '1x' }, styleProps: ['padding'] });

export const styles: Styles = {
  fill: { _: '#white', hovered: '#gray' },
  padding: { __: '1x', _: '2x', '@media(w < 600px)': '3x' },
  width: { _: '10x', [`@media(w < ${breakpoint}px)`]: '5x' },
  height: { _: '10x', [state]: '5x' },
  color: byState,
  border: { ...byState, _: '1bw' },
  opacity: { _: 1, disabled: null, hovered: '@inherit' },
  $gap: { _: '1x', active: '2x' },
  Title: { preset: { _: 't3', large: 't2' } },
};

export const recipe: RecipeStyles = { fill: { _: '#white' } };
export const prop: StylePropValue<string> = { __: '1x', _: '2x' };
export const element = <Box padding={{ _: '1x', active: '2x' }} />;

export const wrongValue: Styles = {
  // @ts-expect-error A reserved key takes the values of the style.
  overscrollBehaviorX: { _: 'invalid' },
};

export const old: Styles = {
  // @ts-expect-error
  fill: { '': '#white', hovered: '#gray' },
  // @ts-expect-error
  opacity: { '': 1 },
  Title: {
    // @ts-expect-error
    preset: { '': 't3', large: 't2' },
  },
};
export const oldToken: Styles = {
  // @ts-expect-error
  $gap: { '': '1x', active: '2x' },
};
export const oldRecipe: RecipeStyles = {
  // @ts-expect-error
  fill: { '': '#white' },
};
// @ts-expect-error
export const oldProp: StylePropValue<string> = { '': '1x' };
// @ts-expect-error
export const oldElement = <Box padding={{ '': '1x', active: '2x' }} />;

// The error is at the key, not at the call: there it doesn't name the fix.
tasty({
  styles: {
    color: {
      // @ts-expect-error
      '': '#text',
    },
    Title: {
      color: {
        // @ts-expect-error
        '': '#text',
      },
    },
  },
});
tasty(Box, {
  styles: {
    color: {
      // @ts-expect-error
      '': '#text',
    },
  },
});
// @ts-expect-error
tasty({ variants: { danger: { color: { '': '#danger' } } } });
// @ts-expect-error
useStyles({ color: { '': '#text' } });
// @ts-expect-error
useGlobalStyles('body', { color: { '': '#text' } });
// @ts-expect-error
useKeyframes({ '': { opacity: 0 }, to: { opacity: 1 } });
// @ts-expect-error
mergeStyles({ color: '#text' }, { color: { '': '#text' } });

configure({
  // @ts-expect-error
  tokens: { '#text': { '': '#black', '@dark': '#white' } },
  presets: {
    t1: {
      fontSize: '16px',
      lineHeight: '24px',
      // @ts-expect-error
      fontWeight: { '': 400, '@dark': 300 },
    },
  },
});

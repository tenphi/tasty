// A selector is not a style key: the types reject the common ones, and accept
// every other name that styles can have.
import { mergeStyles, tasty, useGlobalStyles, useStyles } from '../src/index';
import type { RecipeStyles, Styles } from '../src/index';

declare const name: string;
declare const index: number;
declare const values: Record<string, string>;
declare const subElements: Record<string, Styles>;
declare const fills: Record<string, { fill: string }>;
declare const recipe: RecipeStyles;

const Box = tasty({ styles: { padding: '1x' } });

export const styles: Styles = {
  fill: { _: '#white', ':hover': '#gray', '.active': '#gray' },
  Before: { $: '&::before', content: '""' },
  Title: { $: '> Body >', Icon: { $: '&:hover', fill: '#gray' } },
  $gap: '1x',
  '#accent': '#purple',
  '@phone': '@media(w < 600px)',
  '-webkit-text-stroke': '1px',
};
export const computed: Styles = {
  fill: '#white',
  [name]: { fill: '#white' },
  Row: { [name]: { fill: '#white' } },
};
export const computedPart: Styles = { [`Row${index}`]: { fill: '#white' } };
export const records: Styles[] = [values, subElements, fills, recipe];
export const spread: Styles = { ...subElements, ...fills, padding: '1x' };
tasty({ styles: { [name]: { fill: '#white' } } });
useStyles({ [name]: { fill: '#white' } });

export const state: Styles = {
  // @ts-expect-error
  '&:hover': { fill: '#gray' },
};
export const pseudoElement: Styles = {
  fill: '#white',
  // @ts-expect-error
  '&::before': { content: '""', fill: { _: '#white', hovered: '#gray' } },
  Title: {
    // @ts-expect-error
    '&::after': { content: '""' },
  },
};
export const wrongRecipe: RecipeStyles = {
  // @ts-expect-error
  '&:hover': { fill: '#gray' },
};
tasty({
  styles: {
    // @ts-expect-error
    '&:hover': { fill: '#gray' },
  },
});
tasty(Box, {
  styles: {
    // @ts-expect-error
    '&::placeholder': { color: '#gray' },
  },
});
tasty({
  variants: {
    danger: {
      // @ts-expect-error
      '&:hover': { fill: '#gray' },
    },
  },
});
// @ts-expect-error
export const element = <Box styles={{ '&:hover': { fill: '#gray' } }} />;
// @ts-expect-error
useStyles({ '&:hover': { fill: '#gray' } });
// @ts-expect-error
useGlobalStyles('a', { '&:hover': { fill: '#gray' } });
// @ts-expect-error
mergeStyles({ '&:hover': { fill: '#gray' } });

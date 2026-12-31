// A recipe takes styles and at-rules, and no sub-elements.
import { configure, type RecipeStyles } from '../src/index';

export const pulsing: RecipeStyles = {
  padding: '2x',
  fill: { _: '#surface', '@mobile': '#clear' },
  animation: 'pulse 1s infinite',
  '@mobile': '@media(w < 600px)',
  $gap: '1x',
  '#accent': '#purple',
  '-webkit-tap-highlight-color': 'transparent',
  '@keyframes': { pulse: { '50%': { opacity: 0.5, $gap: 2 } } },
  '@property': { $angle: { syntax: '<angle>', initialValue: '0deg' } },
  '@font-face': { Brand: [{ src: 'url(brand.woff2)', fontWeight: 400 }] },
  '@counter-style': { dots: { system: 'cyclic', symbols: '"•"' } },
  '@function': { $$half: { args: ['$value'], result: '($value / 2)' } },
};

configure({
  recipes: {
    pulsing,
    fading: { '@keyframes': { fade: { to: { opacity: 0 } } } },
    // @ts-expect-error The steps of keyframes are objects.
    old: { '@keyframes': { fade: { to: 'opacity: 0' } } },
    // @ts-expect-error A font needs a `src`.
    font: { '@font-face': { Brand: { fontWeight: 400 } } },
    // @ts-expect-error A recipe has no sub-elements.
    card: { Title: { color: { _: '#text', hovered: '#accent' } } },
    // @ts-expect-error The default state is `_`.
    row: { fill: { '': '#surface' } },
  },
});

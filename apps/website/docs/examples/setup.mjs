import { configure } from '@tastyle/react';

configure({
  tokens: { '#accent': 'oklch(48% 0.15 270)', $inset: '2x' },
  states: { '@roomy': '@(w >= 640px)' },
  presets: {
    price: { fontSize: '1rem', lineHeight: '1.4', fontWeight: '600' },
  },
  recipes: {
    receipt: { border: '#accent', padding: '$inset', radius: '1r' },
  },
});

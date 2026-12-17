import { configure } from '@tenphi/tasty';
import { glaze } from '@tenphi/glaze';

const primary = glaze(271, 84);

primary.colors({
  surface: { hue: 90, tone: 98, saturation: 0.3 },
  text: {
    base: 'surface',
    hue: 90,
    tone: 5,
    contrast: 'AAA',
    saturation: 0.035,
  },
  'text-soft': {
    base: 'surface',
    hue: 90,
    tone: 31,
    contrast: ['AA', 'AAA'],
    saturation: 0.095,
  },
  border: {
    base: 'surface',
    hue: 90,
    tone: ['-13', '-45'],
    saturation: 0.12,
  },
  'accent-surface-text': { tone: 100, saturation: 0, mode: 'fixed' },
  'accent-surface': {
    base: 'accent-surface-text',
    tone: 42,
    contrast: ['AA', 7],
    mode: 'fixed',
  },
  'accent-text': {
    base: 'surface',
    tone: 42,
    contrast: ['AA', 'AAA'],
  },
  shadow: { type: 'shadow', bg: 'surface', intensity: [6, 0] },
  'accent-shadow': {
    type: 'shadow',
    bg: 'surface',
    fg: 'accent-surface',
    intensity: [6, 0],
  },
});

const danger = primary.extend({ hue: 29, saturation: 82 });
const success = primary.extend({ hue: 163 });
const warning = primary.extend({ hue: 70 });
const info = primary.extend({ hue: 237, saturation: 74 });

export const palette = glaze.palette(
  { primary, danger, success, warning, info },
  { primary: 'primary' },
);

configure({
  units: { bw: 'var(--border-width)' },
  tokens: {
    ...palette.tasty({
      modes: { highContrast: true },
      states: {
        dark: '@dark-root',
        highContrast: '@high-contrast-root',
      },
    }),
    $gap: '8px',
    $radius: '8px',
    '$border-width': '1px',
    $transition: { '': '80ms', '@reduce-motion': '0s' },
  },
  presets: {
    t1m: { fontSize: '20px', lineHeight: '1.5', fontWeight: '500' },
    t2: { fontSize: '16px', lineHeight: '1.5', fontWeight: '400' },
    t2m: { fontSize: '16px', lineHeight: '1.5', fontWeight: '500' },
    t3: { fontSize: '14px', lineHeight: '1.5', fontWeight: '400' },
    t3m: { fontSize: '14px', lineHeight: '1.5', fontWeight: '500' },
  },
  globalStyles: {
    body: {
      fill: '#surface',
      color: '#text',
      preset: 't2',
      margin: 0,
      padding: '2x',
    },
  },
  states: {
    '@mobile': '@media(w < 768px)',
    '@tablet': '@media(w < 1024px)',
    '@desktop': '@media(w >= 1024px)',
    '@dark-root':
      'schema=dark | (!schema & @media(prefers-color-scheme: dark))',
    '@high-contrast-root':
      'contrast=more | (!contrast & @media(prefers-contrast: more))',
    '@dark':
      '@root(schema=dark) | (!@root(schema) & @media(prefers-color-scheme: dark))',
    '@high-contrast':
      '@root(contrast=more) | (!@root(contrast) & @media(prefers-contrast: more))',
    '@reduce-motion': '@media(prefers-reduced-motion: reduce)',
  },
});

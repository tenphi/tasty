import { configure } from '@tastyle/react';
import { glaze } from '@tenphi/glaze';

const primary = glaze(271, 84);

primary.colors({
  surface: { hue: 271, tone: 100, saturation: 0.15 },
  text: {
    base: 'surface',
    hue: 271,
    tone: 5,
    contrast: 'AAA',
    saturation: 0.02,
  },
  'text-soft': {
    base: 'surface',
    hue: 271,
    tone: 31,
    contrast: ['AA', 'AAA'],
    saturation: 0.05,
  },
  border: {
    base: 'surface',
    hue: 271,
    tone: ['-13', '-45'],
    saturation: 0.06,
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
  units: { bw: 'var(--border-width)', ow: 'var(--outline-width)' },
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
    '$outline-width': '2px',
    $transition: { _: '80ms', '@reduce-motion': '0s' },
  },
  // Recipes keep the stage and controls consistent across examples.
  recipes: {
    pancake: {
      width: 'min(28x, 100%)',
      height: '3x',
      radius: 'round',
      fill: '#warning-accent-surface',
      border: '#surface',
    },
    syrup: {
      image: 'linear-gradient(115deg, #clear 35%, #text.4 35% 51%, #clear 51%)',
      transform: { _: 'none', ':nth-child(even)': 'translateX(1x)' },
    },
    stage: {
      display: 'grid',
      gap: '2x',
      width: 'max 52x',
      margin: '0 auto',
    },
    row: {
      display: 'flex',
      flow: 'row wrap',
      alignItems: 'center',
      gap: '1x',
    },
    panel: {
      display: 'grid',
      gap: '2x',
      padding: 'clamp(2x, 5vw, 3x)',
      border: '#border',
      radius: '2.5r',
      fill: '#surface',
      shadow: '0 0.75x 2x #shadow',
    },
    action: {
      preset: 'control',
      cursor: 'pointer',
      padding: '1x 1.75x',
      height: 'min 5x',
      radius: '1.5r',
      border: '#current.22',
      color: '#text',
      fill: {
        _: '#surface',
        // A tint painted over the surface, so the button stays opaque.
        'hovered | :hover': '#surface+#accent-text.07',
        selected: '#surface+#accent-text.14',
        'pressed | :active': '#surface+#accent-text.2',
      },
      outline: {
        _: 'none',
        'focus-visible | :focus-visible': '1ow #accent-text / 0.375x',
      },
      transition: 'theme',
    },
  },
  presets: {
    display: {
      fontSize: 'clamp(32px, 9vw, 56px)',
      lineHeight: '1',
      fontWeight: '800',
      letterSpacing: '-0.045em',
    },
    title: {
      fontSize: 'clamp(23px, 6vw, 32px)',
      lineHeight: '1.1',
      fontWeight: '700',
      letterSpacing: '-0.03em',
    },
    label: {
      fontFamily: 'monospace',
      fontSize: '13px',
      lineHeight: '1.4',
      fontWeight: '600',
      letterSpacing: '0.06em',
      textTransform: 'uppercase',
    },
    control: { fontSize: '15px', lineHeight: '1.4', fontWeight: '600' },
    t1m: { fontSize: '20px', lineHeight: '1.5', fontWeight: '500' },
    t2: { fontSize: '16px', lineHeight: '1.5', fontWeight: '400' },
    t2m: { fontSize: '16px', lineHeight: '1.5', fontWeight: '500' },
    t3: { fontSize: '14px', lineHeight: '1.5', fontWeight: '400' },
    t3m: { fontSize: '14px', lineHeight: '1.5', fontWeight: '500' },
  },
  globalStyles: {
    '*, *::before, *::after': { boxSizing: 'border-box' },
    body: {
      display: 'grid',
      alignItems: 'center',
      height: 'min 100dvh',
      gridColumns: 'minmax(0, 1fr)',
      fill: '#surface',
      color: '#text',
      preset: 't2',
      margin: 0,
      padding: 'clamp(1.5x, 4vw, 3x)',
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

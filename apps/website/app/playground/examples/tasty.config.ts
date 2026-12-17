const COLORS = [
  'surface',
  'text',
  'text-soft',
  'border',
  'accent-surface-text',
  'accent-surface',
  'accent-text',
  'shadow',
  'accent-shadow',
];

const THEMES = ['primary', 'danger', 'success', 'warning', 'info'];

export default {
  setup: './default-config.ts',
  tokens: [
    ...COLORS.map((c) => `#${c}`),
    ...THEMES.flatMap((t) => COLORS.map((c) => `#${t}-${c}`)),
    '$gap',
    '$radius',
    '$border-width',
    '$transition',
    '$outline-width',
  ],

  recipes: ['pancake', 'syrup', 'stage', 'row', 'panel', 'action'],

  presets: [
    'display',
    'title',
    'label',
    'control',
    't1m',
    't2',
    't2m',
    't3',
    't3m',
  ],

  states: [
    '@mobile',
    '@tablet',
    '@desktop',
    '@dark-root',
    '@high-contrast-root',
    '@dark',
    '@high-contrast',
    '@reduce-motion',
  ],
};

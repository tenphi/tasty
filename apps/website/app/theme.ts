import { glaze } from '@tenphi/glaze';
import { brandBlue, brandRed, ink, secondary, surface } from './brand.mjs';

const blue = glaze(brandBlue);

blue.colors({
  surface,
  'surface-2': {
    base: 'surface',
    tone: '-2',
    hue: surface.hue,
    saturation: 0.18,
  },
  'surface-3': {
    base: 'surface',
    tone: '-6',
    hue: surface.hue,
    saturation: 0.12,
  },
  text: { ...ink, base: 'surface', contrast: 'AAA' },
  'text-2': {
    base: 'surface-2',
    ...ink,
    contrast: 'AAA',
  },
  'text-3': {
    base: 'surface-3',
    ...ink,
    contrast: 'AAA',
  },
  'text-soft': {
    base: 'surface',
    ...secondary,
    contrast: ['AA', 'AAA'],
  },
  'text-soft-2': {
    base: 'surface-2',
    ...secondary,
    contrast: ['AA', 'AAA'],
  },
  'text-soft-3': {
    base: 'surface-3',
    ...secondary,
    contrast: ['AA', 'AAA'],
  },
  border: {
    base: 'surface',
    hue: surface.hue,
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
  'accent-surface-2': {
    base: 'accent-surface-text',
    tone: 38,
    contrast: [5, 7.5],
    mode: 'fixed',
  },
  'accent-surface-3': {
    base: 'accent-surface-text',
    tone: 34,
    contrast: [5.5, 8],
    mode: 'fixed',
  },
  'accent-text': {
    base: 'surface',
    tone: 42,
    contrast: ['AA', 'AAA'],
  },
  'accent-text-2': {
    base: 'surface-2',
    tone: 42,
    contrast: ['AA', 'AAA'],
  },
  'accent-text-3': {
    base: 'surface-3',
    tone: 42,
    contrast: ['AA', 'AAA'],
  },
  'pop-surface': {
    base: 'accent-surface-text',
    tone: '-48',
    contrast: ['AA', 'AAA'],
    mode: 'fixed',
    saturation: 1,
  },
  'pop-text': {
    base: 'surface',
    tone: '+1',
    contrast: ['AA', 'AAA'],
    saturation: 1,
  },
  'pop-text-2': {
    base: 'surface-2',
    tone: '+1',
    contrast: ['AA', 'AAA'],
    saturation: 1,
  },
  icon: { tone: 55, saturation: 0.9 },
  disabled: { tone: 80, saturation: 0.15 },
  'shadow-border': { tone: 20, mode: 'fixed' },
  // Glaze 3 uses tone steps; high-contrast black has no shadow headroom.
  'shadow-logo': {
    type: 'shadow',
    bg: 'surface',
    fg: 'shadow-border',
    intensity: [6, 0],
  },
  'shadow-sm': {
    type: 'shadow',
    bg: 'surface',
    intensity: [2, 0],
  },
  'shadow-md': {
    type: 'shadow',
    bg: 'surface',
    intensity: [4, 0],
  },
  'shadow-lg': {
    type: 'shadow',
    bg: 'surface',
    intensity: [6, 0],
  },
  'shadow-accent-sm': {
    type: 'shadow',
    bg: 'surface-3',
    fg: 'accent-surface',
    intensity: [2, 0],
  },
  'shadow-accent-md': {
    type: 'shadow',
    bg: 'surface-3',
    fg: 'accent-surface',
    intensity: [4, 0],
  },
  'shadow-accent-inset-2': {
    type: 'shadow',
    bg: 'accent-surface',
    intensity: [12, 0],
  },
  'shadow-inset-2': {
    type: 'shadow',
    bg: 'surface-2',
    intensity: [6, 0],
  },
  overlay: { tone: 10, opacity: 0.5 },
});

const coral = blue.extend(brandRed);

const teal = blue.extend({ hue: 163 });

const amber = blue.extend({ hue: 70 });

const violet = blue.extend({ hue: 299 });

const rose = blue.extend({ hue: 352 });

const lime = blue.extend({ hue: 125 });

const syntax = glaze(brandBlue);
syntax.colors({
  bg: surface,
  text: {
    base: 'bg',
    ...ink,
    contrast: 'AAA',
  },
  comment: {
    base: 'bg',
    contrast: ['AA', 'AAA'],
    saturation: 0.05,
    hue: ink.hue,
  },
  punctuation: {
    base: 'bg',
    contrast: ['AA', 'AAA'],
    saturation: 0.05,
    hue: ink.hue,
  },
  keyword: {
    base: 'bg',
    tone: 42,
    contrast: ['AA', 'AAA'],
    saturation: 1,
  },
  string: {
    base: 'bg',
    tone: 46,
    contrast: ['AA', 'AAA'],
    saturation: 0.85,
    hue: brandRed.hue,
  },
  token: {
    base: 'bg',
    contrast: ['AA', 'AAA'],
    saturation: 0.55,
    hue: 125,
  },
  property: {
    base: 'bg',
    contrast: ['AA', 'AAA'],
    saturation: 0.55,
    hue: 163,
  },
  number: {
    base: 'bg',
    contrast: ['AA', 'AAA'],
    saturation: 0.6,
    hue: 70,
  },
  function: {
    base: 'bg',
    contrast: ['AA', 'AAA'],
    saturation: 0.85,
  },
  value: {
    base: 'bg',
    contrast: ['AA', 'AAA'],
    saturation: 0.7,
  },
  operator: {
    base: 'bg',
    contrast: ['AA', 'AAA'],
    saturation: 0.5,
    hue: 352,
  },
});

export const palette = glaze.palette(
  { violet, coral, teal, amber, blue, rose, lime, syntax },
  { primary: 'blue' },
);

export const colorTokens = palette.tasty({
  prefix: true,
  modes: { highContrast: true },
  states: {
    dark: '@dark-root',
    highContrast: '@high-contrast-root',
  },
});

export const TINT_NAMES = [
  'coral',
  'teal',
  'amber',
  'blue',
  'rose',
  'lime',
  'violet',
] as const;

export type TintName = (typeof TINT_NAMES)[number];

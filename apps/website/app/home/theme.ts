import { glaze } from '@tenphi/glaze';
import { brandBlue, brandRed } from '../brand.mjs';

// Author tones so Glaze applies its default windows in every scheme. The
// neutrals take the brand hue, as in app/brand.mjs; saturation 100 lets each
// color state its own.
export const homeTheme = glaze(brandBlue.hue, 100);

homeTheme.colors({
  paper: { tone: 100, saturation: 0.125 },
  'control-shadow': { type: 'shadow', bg: 'paper', intensity: [8, 0] },
  panel: { base: 'paper', tone: '-4', saturation: 0.05 },
  field: { tone: 100, saturation: 0.04 },
  ink: { base: 'paper', tone: 5, saturation: 0.017, contrast: 'AAA' },
  secondary: { base: 'panel', tone: 31, saturation: 0.04, contrast: 'AA' },
  line: { base: 'paper', tone: ['-13', '-45'], saturation: 0.05 },
  muted: { base: 'paper', tone: ['-30', '-50'], saturation: 0.04 },
  'field-border': { base: 'field', tone: 49, saturation: 0.03, contrast: 3 },
  danger: {
    hue: brandRed.hue,
    saturation: brandRed.saturation / 100,
    tone: 52,
    base: 'paper',
    contrast: 'AA',
  },
  'error-panel': {
    type: 'mix',
    base: 'paper',
    target: 'danger',
    space: 'srgb',
    value: 9,
  },
  error: {
    hue: brandRed.hue,
    saturation: 0.84,
    tone: 42,
    base: 'error-panel',
    contrast: 'AA',
  },
  focus: { hue: 58, tone: 33, base: 'paper', contrast: 'AA' },
  literal: {
    hue: 70,
    saturation: 0.81,
    tone: 40,
    base: 'panel',
    contrast: 'AA',
  },
  blue: {
    hue: brandBlue.hue,
    saturation: brandBlue.saturation / 100,
    tone: 42,
    base: 'panel',
    contrast: 'AA',
  },
  mint: { hue: 163, tone: 43, base: 'panel', contrast: 'AA' },
  plum: { hue: 299, saturation: 0.84, tone: 42, base: 'panel', contrast: 'AA' },
  pink: { hue: 352, saturation: 0.94, tone: 47, base: 'panel', contrast: 'AA' },
  knockout: { tone: 100, saturation: 0 },
  highlight: { hue: 90, tone: 90, base: 'ink', contrast: 'AA' },

  // Keep the shop identities and illustrations recognizable as the window changes.
  'sundae-wrapper': { hue: 90, tone: 89, mode: 'fixed' },
  'sundae-stock': { hue: 90, tone: 99, mode: 'fixed' },
  'sundae-print': {
    hue: 36,
    saturation: 0.65,
    tone: 18,
    mode: 'fixed',
    base: 'sundae-wrapper',
    contrast: 'AA',
  },
  'night-wrapper': { hue: 286, saturation: 0.57, tone: 11, mode: 'fixed' },
  'night-stock': { hue: 285, saturation: 0.57, tone: 6, mode: 'fixed' },
  'night-print': {
    hue: 302,
    saturation: 0.82,
    tone: 91,
    mode: 'fixed',
    base: 'night-wrapper',
    contrast: 'AA',
  },
  'soft-wrapper': { hue: 353, tone: 85, mode: 'fixed' },
  'soft-stock': { hue: 66, saturation: 0.68, tone: 95, mode: 'fixed' },
  'soft-print': {
    hue: 353,
    saturation: 0.64,
    tone: 21,
    mode: 'fixed',
    base: 'soft-wrapper',
    contrast: 'AA',
  },

  pistachio: { hue: 125, saturation: 0.68, tone: 84, mode: 'fixed' },
  'pistachio-chip': { hue: 122, saturation: 0.73, tone: 44, mode: 'fixed' },
  cherry: { hue: 11, saturation: 0.83, tone: 68, mode: 'fixed' },
  'cherry-chip': { hue: 12, saturation: 0.9, tone: 34, mode: 'fixed' },
  lemon: { hue: 95, tone: 91, mode: 'fixed' },
  'lemon-chip': { hue: 102, tone: 98, mode: 'fixed' },
});

export const homeColors = homeTheme.tasty({
  modes: { highContrast: true },
  states: { dark: '@dark-root', highContrast: '@high-contrast-root' },
});

function type(
  size: string | Record<string, string>,
  weight = '500',
  leading = '1.3',
  spacing = '-0.025em',
) {
  return {
    fontSize: size,
    fontWeight: weight,
    lineHeight: leading,
    letterSpacing: spacing,
  };
}

export const homePresets = {
  'home-question': type(
    { '': 'min(6.42vw, 78px)', '@mobile': '8vw' },
    '800',
    '1.02',
    '-0.04em',
  ),
  'home-stat': type(
    { '': 'min(13vw, 158px)', '@mobile': '17vw' },
    '800',
    '0.9',
    '-0.04em',
  ),
  'home-result': type('clamp(16px, 1.8vw, 21px)', '600', '1.28', '-0.03em'),
  'home-summary': type('clamp(17px, 2.1vw, 23px)', '600', '1.25', '-0.035em'),
  'home-close': type(
    { '': 'min(7.8vw, 94px)', '@mobile': '9.4vw' },
    '800',
    '0.98',
    '-0.041em',
  ),
  'home-cta': type('clamp(14px, 1.75vw, 20px)', '600'),
  'home-output': {
    ...type('clamp(14px, 1.8vw, 19px)', '500', '1.2', '-0.045em'),
    fontFamily: '$font-mono',
  },
  'home-size': {
    ...type('clamp(12px, 1.4vw, 16px)', '500', '1'),
    fontFamily: '$font-mono',
  },
  'home-sundae': {
    ...type(
      { '': 'min(6.25vw, 76px)', '@mobile': '12vw' },
      '700',
      '0.96',
      '-0.055em',
    ),
    fontFamily: 'Georgia',
    fontStyle: 'italic',
  },
  'home-night': {
    ...type(
      { '': 'min(3.8vw, 46px)', '@mobile': '7.29vw' },
      '500',
      '1.58',
      '-0.045em',
    ),
    fontFamily: 'Georgia',
  },
  'home-soft': type(
    { '': 'min(4.3vw, 52px)', '@mobile': '8.23vw' },
    '800',
    '1.395',
    '-0.04em',
  ),
  'home-stamp': type(
    { '': 'min(5.3vw, 64px)', '@mobile': '9.9vw' },
    '500',
    '1',
  ),
  'home-menu': type('clamp(16px, 1.95vw, 21px)', '600'),
  'home-nav': type('clamp(13px, 1.58vw, 16px)', '600'),
  'home-logo': type('clamp(25px, 3.55vw, 38px)', '800', '1', '-0.015em'),
  'home-deck': type(
    {
      '': 'clamp(16px, min(1.98vw, 2.72vh), 23px)',
      '@phone': 'clamp(14px, 3.65vw, 17px)',
    },
    '400',
    '1.38',
    '-0.022em',
  ),
  'home-inline': {
    ...type('0.92em', '500', '1.2', '-0.04em'),
    fontFamily: '$font-mono',
  },
  'home-link': type('clamp(14px, 1.65vw, 17px)', '600'),
  'home-action': type('1em', '600', '1.1'),
  'home-button': type('clamp(13px, 1.4vw, 16px)', '600'),
  'home-check': type('clamp(14px, 1.54vw, 16px)'),
  'home-caption': {
    ...type('0.85em', '500', '1.3', '0.04em'),
    textTransform: 'uppercase',
  },
  'home-request': type(
    { '': 'min(4.28vw, clamp(44px, 6vh, 52px))', '@phone': '6.45vw' },
    '800',
    '1.18',
    '-0.041em',
  ),
  'home-response': {
    ...type(
      {
        '': 'clamp(14px, 1.96vw, 21px)',
        '@phone': 'clamp(11px, 3.48vw, 16px)',
      },
      '500',
      '1.5',
      '-0.05em',
    ),
    fontFamily: '$font-mono',
  },
  'home-name': type('clamp(14px, 1.7vw, 18px)', '600', '1.2'),
  'home-option': type('clamp(16px, 1.6vw, 18px)', '600', '1.25'),
  'home-select': type('1em', '600', '1.25', '-0.035em'),
  'home-field': type('clamp(17px, 2.3vw, 26px)', '600', '1.25', '-0.043em'),
  'home-note': type('clamp(13px, 1.5vw, 16px)'),
  'home-state': {
    ...type('clamp(10px, 1.14vw, 13px)', '500', '1.3', '0.02em'),
    fontFamily: '$font-mono',
    textTransform: 'uppercase',
  },
  'home-byline': {
    ...type('clamp(10px, 1.38vw, 15px)', '500', '1', '0.025em'),
    fontFamily: '$font-mono',
    textTransform: 'uppercase',
  },
  'home-title': {
    fontSize: {
      '': 'min(8.35vw, clamp(90px, 11.6vh, 102px))',
      '@phone': '12.8vw',
    },
    fontWeight: '800',
    lineHeight: '1',
    letterSpacing: '-0.041em',
  },
  'home-decision': type(
    { '': '0.73em', '@phone': '0.9em' },
    '800',
    '1.04',
    '-0.041em',
  ),
  'home-heading': {
    fontSize: { '': 'min(5.02vw, 62px)', '@mobile': '8.4vw' },
    fontWeight: '800',
    lineHeight: '1.02',
    letterSpacing: '-0.041em',
  },
  'home-subheading': {
    fontSize: 'clamp(21px, 2.45vw, 30px)',
    fontWeight: '700',
    lineHeight: '1.1',
    letterSpacing: '-0.04em',
  },
  'home-body': {
    fontSize: 'clamp(16px, 1.67vw, 19px)',
    fontWeight: '400',
    lineHeight: '1.5',
    letterSpacing: '-0.018em',
  },
  'home-label': {
    fontSize: 'clamp(11px, 1.2vw, 14px)',
    fontFamily: '$font-mono',
    fontWeight: '500',
    lineHeight: '1.3',
    letterSpacing: '0.045em',
    textTransform: 'uppercase',
  },
  'home-code': {
    fontSize: {
      '': 'clamp(12px, 1.39vw, 16px)',
      '@mobile': 'clamp(11px, 3.2vw, 16px)',
    },
    fontFamily: '$font-mono',
    fontWeight: '500',
    lineHeight: '1.5',
    letterSpacing: '-0.03em',
  },
};

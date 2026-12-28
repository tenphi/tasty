import type { ConfigTokens } from '../styles/types';

import type { StateMap } from './styles';

/**
 * The words that change a preset, as in `preset: 't2 / strong'`. `preset` reads
 * them before the names and in any case, so no preset can have one as its name.
 */
export const PRESET_MODIFIERS = new Set([
  'strong',
  'bold',
  'italic',
  'icon',
  'tight',
  'normal',
]);

/**
 * A typography token value: plain value or a state map for responsive/theme-aware presets.
 *
 * @example
 * // Plain value
 * fontWeight: '400'
 * // State map
 * fontWeight: { _: '400', '@dark': '300' }
 */
export type TypographyTokenValue =
  | string
  | number
  | StateMap<string | number | false | undefined | null | '@inherit'>;

/**
 * Typography preset configuration.
 * Each preset defines font properties that get expanded into CSS custom properties.
 * All fields accept plain values or state maps for responsive/theme-aware tokens.
 * A number is in pixels in `fontSize`, `letterSpacing` and `iconSize`, and a
 * ratio in `lineHeight`.
 *
 * Use with `generateTypographyTokens()` to create typography tokens for your design system.
 */
export interface TypographyPreset {
  fontSize: TypographyTokenValue;
  lineHeight: TypographyTokenValue;
  letterSpacing?: TypographyTokenValue;
  fontWeight: TypographyTokenValue;
  boldFontWeight?: TypographyTokenValue;
  iconSize?: TypographyTokenValue;
  textTransform?: TypographyTokenValue;
  fontFamily?: TypographyTokenValue;
  fontStyle?: TypographyTokenValue;
}

/** Give a number the unit that it gets in a style, in a state map too. */
function toLength<T>(value: T): T | string {
  if (typeof value === 'number') return `${value}px`;
  if (!value || typeof value !== 'object') return value;

  return Object.fromEntries(
    Object.entries(value).map(([state, item]) => [state, toLength(item)]),
  ) as T;
}

/**
 * Generate typography tokens with $ prefix for CSS custom properties.
 *
 * Each preset generates the following CSS custom properties:
 * - `${name}-font-size`
 * - `${name}-line-height`
 * - `${name}-letter-spacing`
 * - `${name}-font-weight`
 * - `${name}-bold-font-weight` (if defined)
 * - `${name}-icon-size` (if defined)
 * - `${name}-text-transform` (if defined)
 * - `${name}-font-family` (if defined)
 * - `${name}-font-style` (if defined)
 *
 * @param presets - Typography presets object
 * @returns ConfigTokens object with $ prefixed keys
 *
 * @example
 * const customTokens = generateTypographyTokens({
 *   myHeading: { fontSize: '24px', lineHeight: '32px', fontWeight: '700' },
 *   body: { fontSize: '16px', lineHeight: '24px', fontWeight: '400' },
 * });
 */
export function generateTypographyTokens(
  presets: Record<string, TypographyPreset>,
): ConfigTokens {
  const tokens: ConfigTokens = {} as ConfigTokens;

  for (const [name, preset] of Object.entries(presets)) {
    if (PRESET_MODIFIERS.has(name.toLowerCase())) {
      throw new Error(
        `Invalid typography preset name "${name}". This name is reserved as a preset modifier.`,
      );
    }

    tokens[`$${name}-font-size`] = toLength(preset.fontSize);
    tokens[`$${name}-line-height`] = preset.lineHeight;
    tokens[`$${name}-letter-spacing`] = toLength(
      preset.letterSpacing ?? 'normal',
    );
    tokens[`$${name}-font-weight`] = preset.fontWeight;

    if (preset.boldFontWeight !== undefined) {
      tokens[`$${name}-bold-font-weight`] = preset.boldFontWeight;
    }

    if (preset.iconSize !== undefined) {
      tokens[`$${name}-icon-size`] = toLength(preset.iconSize);
    }

    if (preset.textTransform !== undefined) {
      tokens[`$${name}-text-transform`] = preset.textTransform;
    }

    if (preset.fontFamily !== undefined) {
      tokens[`$${name}-font-family`] = preset.fontFamily;
    }

    if (preset.fontStyle !== undefined) {
      tokens[`$${name}-font-style`] = preset.fontStyle;
    }
  }

  return tokens;
}

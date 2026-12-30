import { CSS_WIDE_KEYWORDS } from '../parser/const';
import { isColorKeyword } from '../utils/color-math';
import { normalizeDslName } from '../utils/string';
import { parseStyle, resolveCustomProperties } from '../utils/styles';
import { PRESET_MODIFIERS } from '../utils/typography';
import { checkInDevEnv } from '../utils/warnings';
import { createHandler } from './create-handler';
import { checkFontNames, isBareNumber, warnValue } from './read-groups';
import type { CSSMap } from '../utils/styles';

// `$font-sans-fallback` / `$font-mono-fallback` are Tasty default properties
// holding full font stacks, so they need no fallback of their own.
const SANS_FONT = 'var(--font-sans, var(--font-sans-fallback))';
const MONO_FONT = 'var(--font-mono, var(--font-mono-fallback))';

/**
 * Convert a value to CSS, handling numbers as pixels for numeric properties
 */
function toCSS(
  value: string | number | undefined,
  isNumeric: boolean,
): string | null {
  if (value == null) return null;
  if (typeof value === 'number') {
    return isNumeric ? `${value}px` : String(value);
  }
  // Parse through style parser to handle custom units like 1x, 2r, etc.
  const processed = parseStyle(value);
  // A `$name-color` reference lands in the color bucket, not `values`, so the
  // fallback still has to substitute custom properties rather than emit the
  // raw DSL.
  return processed.groups[0]?.values[0] || resolveCustomProperties(value);
}

function setCSSValue(
  styles: CSSMap,
  styleName: string,
  presetName: string,
  mode?: 'var' | 'css',
) {
  let value = presetName;

  if (!CSS_WIDE_KEYWORDS.has(presetName)) {
    const fontSuffix = styleName === 'font-family' ? `, ${SANS_FONT}` : '';

    const defaultValue = `var(--default-${styleName}${fontSuffix})`;

    if (presetName === 'default') {
      value = `${defaultValue}${fontSuffix}`;
    } else {
      value = `var(--${presetName}-${styleName}, ${defaultValue})${fontSuffix}`;
    }
  }

  if (mode !== 'css') {
    styles[`--${styleName}`] = value;
  }

  if (mode !== 'var') {
    styles[styleName] = value;
  }
}

interface PresetStyleProps {
  preset?: string | boolean;
  fontSize?: string | number;
  lineHeight?: string | number;
  textTransform?: string;
  letterSpacing?: string | number;
  fontWeight?: string | number;
  fontStyle?: string | boolean;
  fontFamily?: string;
  /** Alias for fontFamily with special handling for 'monospace' and boolean */
  font?: string | boolean;
}

/**
 * Resolve font/fontFamily value to CSS font-family string.
 *
 * - `font="monospace"` → var(--font-mono, var(--font-mono-fallback))
 * - `font={true}` → var(--font-sans, var(--font-sans-fallback))
 * - `font="inherit"`, or another CSS-wide keyword → inherit
 * - `font="CustomFont"` → CustomFont, var(--font-sans, …)
 * - `fontFamily="Arial"` → Arial (direct, no fallback)
 */
function resolveFontFamily(
  font: string | boolean | undefined,
  fontFamily: string | undefined,
): string | null {
  // fontFamily takes precedence as a direct value
  if (fontFamily) {
    return resolveCustomProperties(fontFamily);
  }

  if (font == null || font === false) {
    return null;
  }

  if (font === true) {
    return SANS_FONT;
  }

  if (String(font).toLowerCase() === 'monospace') {
    return MONO_FONT;
  }

  const { output } = parseStyle(font);
  if (CSS_WIDE_KEYWORDS.has(output)) return output;

  const family = resolveCustomProperties(font);
  // The parser dropped a value that breaks the CSS.
  return family && `${family}, ${SANS_FONT}`;
}

/**
 * Handles typography preset and individual font properties.
 *
 * Preset syntax uses `/` to separate the name from one or more
 * space-separated modifiers:
 * - `preset="h1"` — name only
 * - `preset="h2 / strong"` — name + modifier
 * - `preset="h2 / strong italic"` — name + multiple modifiers
 * - `preset="bold"` — modifier-only shorthand (name defaults to `inherit`)
 * - `preset="bold italic"` — modifier-only shorthand with multiple modifiers
 *
 * When `preset` is defined, it sets up CSS custom properties for typography.
 * Individual font props can be used with or without `preset`:
 * - With `preset`: overrides the preset value for that property
 * - Without `preset`: outputs the CSS directly
 *
 * Number values are converted to pixels for fontSize and letterSpacing. In
 * lineHeight a number is a ratio, and fontWeight takes it as is (400, 700).
 *
 * font vs fontFamily:
 * - `font` is the recommended prop with special handling (monospace, boolean, fallback)
 * - `fontFamily` is a direct value without special handling
 */
function handlePreset({
  preset,
  fontSize,
  lineHeight,
  textTransform,
  letterSpacing,
  fontWeight,
  fontStyle,
  fontFamily,
  font,
}: PresetStyleProps) {
  // A handler result, not an authoring styles object: every key written below is
  // a kebab-case CSS property or a `--custom-property`.
  const styles: CSSMap = {};
  const hasPreset = preset != null && preset !== false;

  // Handle preset if defined
  if (hasPreset) {
    const presetValue = preset === true ? '' : String(preset);

    const processed = parseStyle(presetValue);
    const group = processed.groups[0];
    const { parts } = group ?? { parts: [] };

    // parts[0] = preset name (or modifiers for shorthand like preset="bold italic")
    // parts[1] = optional space-separated modifiers after slash (e.g. "t3 / strong italic")
    const namePart = parts[0];
    const modPart = parts[1];

    const nameTokens = namePart?.all ?? [];
    const nameMods = namePart?.mods ?? [];
    // Mod-only shorthand: all tokens in parts[0] are recognized modifiers.
    const isModOnly =
      nameMods.length > 0 &&
      nameMods.length === nameTokens.length &&
      nameMods.every((mod) => PRESET_MODIFIERS.has(mod));

    // The first modifier names the preset. A name may also be a color keyword
    // (`mark`, `highlight`), which the parser files as a color instead, so the
    // two are taken in source order.
    const nameToken =
      nameTokens.find(
        (token) =>
          nameMods.includes(token.toLowerCase()) || isColorKeyword(token),
      ) ??
      namePart?.values[0] ??
      '';
    // The name becomes a part of the names of properties, so it follows the same
    // rule as a `$name`. The browser can't build a name from a value, so with a
    // reference there is none: `var(--var(--x)-font-size)` is invalid.
    const isReference = nameToken.includes('var(');
    const name =
      isModOnly || isReference
        ? 'inherit'
        : normalizeDslName(nameToken) || 'inherit';

    const mods = isModOnly ? nameMods : (modPart?.mods ?? []);

    checkInDevEnv(() => {
      if (isReference) {
        warnValue(
          'preset',
          presetValue,
          'a "$token" can\'t name a preset. Write the name itself, such as "h1".',
        );
      } else if (nameTokens.some((word) => word.includes('/'))) {
        warnValue(
          'preset',
          presetValue,
          'write spaces around the slash, such as "h1 / strong".',
        );
      } else if (
        processed.groups.length > 1 ||
        parts.length > (isModOnly ? 1 : 2) ||
        (!isModOnly && nameTokens.length > 1) ||
        modPart?.all.some((word) => !PRESET_MODIFIERS.has(word.toLowerCase()))
      ) {
        warnValue(
          'preset',
          presetValue,
          'this style takes one name, then a slash and its modifiers, such as ' +
            '"h1 / strong italic". The rest is ignored. The modifiers are ' +
            `${[...PRESET_MODIFIERS].join(', ')}.`,
        );
      }
    });

    const isStrong = mods.includes('strong') || mods.includes('bold');
    const isItalic = mods.includes('italic');
    const isIcon = mods.includes('icon');
    const isTight = mods.includes('tight');
    const isNormal = mods.includes('normal');

    // Set preset values for properties not explicitly overridden
    if (fontSize == null) {
      setCSSValue(styles, 'font-size', name, 'css');
    }
    if (lineHeight == null) {
      setCSSValue(styles, 'line-height', name, 'css');
    }
    if (letterSpacing == null) {
      setCSSValue(styles, 'letter-spacing', name, 'css');
    }
    if (fontWeight == null) {
      setCSSValue(styles, 'font-weight', name, 'css');
    }
    if (fontStyle == null) {
      setCSSValue(styles, 'font-style', name, 'css');
    }
    if (textTransform == null) {
      setCSSValue(styles, 'text-transform', name, 'css');
    }
    if (fontFamily == null && font == null) {
      setCSSValue(styles, 'font-family', name, 'css');
    }

    setCSSValue(styles, 'bold-font-weight', name, 'var');
    setCSSValue(styles, 'icon-size', name, 'var');

    if (isStrong) {
      styles['font-weight'] = 'var(--bold-font-weight)';
    }
    if (isItalic) {
      styles['font-style'] = 'italic';
    }
    if (isIcon) {
      styles['font-size'] = 'var(--icon-size)';
      styles['line-height'] = 'var(--icon-size)';
    }
    if (isTight) {
      styles['line-height'] = '1em';
    }
    if (isNormal) {
      styles['line-height'] = 'normal';
    }
  }

  checkInDevEnv(() => {
    for (const [name, value] of Object.entries({ fontSize, letterSpacing })) {
      if (typeof value === 'string' && isBareNumber(value)) {
        warnValue(name, value, 'a number needs a unit, such as "16px".');
      }
    }
    for (const [name, value] of Object.entries({
      fontSize,
      lineHeight,
      letterSpacing,
      fontWeight,
      fontStyle,
    })) {
      if (typeof value !== 'string') continue;

      const { groups } = parseStyle(value);
      const { all = [], values = [] } = groups[0] ?? {};
      const [first = '', angle] = all;
      let max = /^oblique$/i.test(first) && /^[-+.\d]|\(/.test(angle) ? 2 : 1;
      // A value of words goes to the page as it is.
      if (!values.length && all.at(-1) === '!important') max++;
      if (groups.length > 1 || all.length > max || /^[^(]*\//.test(first)) {
        warnValue(
          name,
          value,
          'takes one value. Write each of the others in its own style, such as ' +
            '`lineHeight` or `fontWeight`.',
        );
      }
    }
  });
  checkFontNames('font', font);
  checkFontNames('fontFamily', fontFamily);

  // Handle individual font properties (work with or without preset)
  const fontSizeVal = toCSS(fontSize, true);
  if (fontSizeVal) {
    styles['font-size'] = fontSizeVal;
  }

  // A number is a ratio, as in CSS.
  const lineHeightVal = toCSS(lineHeight, false);
  if (lineHeightVal) {
    styles['line-height'] = lineHeightVal;
  }

  const letterSpacingVal = toCSS(letterSpacing, true);
  if (letterSpacingVal) {
    styles['letter-spacing'] = letterSpacingVal;
  }

  // fontWeight: numbers should NOT get 'px' suffix
  const fontWeightVal = toCSS(fontWeight, false);
  if (fontWeightVal) {
    styles['font-weight'] = fontWeightVal;
  }

  if (fontStyle) {
    styles['font-style'] =
      fontStyle === true ? 'italic' : resolveCustomProperties(fontStyle);
  }

  if (textTransform) {
    styles['text-transform'] = resolveCustomProperties(textTransform);
  }

  // Handle font/fontFamily (font has special handling, fontFamily is direct)
  const fontFamily_ = resolveFontFamily(font, fontFamily);
  if (fontFamily_) {
    styles['font-family'] = fontFamily_;
  }

  if (Object.keys(styles).length === 0) {
    return null;
  }

  return styles;
}

export const presetStyle = createHandler(
  [
    'preset',
    'fontSize',
    'lineHeight',
    'letterSpacing',
    'textTransform',
    'fontWeight',
    'fontStyle',
    'fontFamily',
    'font',
  ],
  handlePreset,
);

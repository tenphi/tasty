import { getEffectivePropertiesByName } from '../config-resources';
import { CSS_WIDE_KEYWORDS } from '../parser/const';
import { readSigns } from '../parser/tokenizer';
import type { ProcessedStyle } from '../parser/types';
import { inferSyntaxFromValue } from '../properties';
import { normalizeDslName, toSnakeCase } from '../utils/string';
import {
  isOpaqueColor,
  normalizeColorTokenValue,
  parseColor,
  parseStyle,
} from '../utils/styles';
import type {
  CSSMap,
  StyleHandler,
  StyleValue,
  StyleValueStateMap,
} from '../utils/styles';

import { checkInDevEnv } from '../utils/warnings';

import { createHandler } from './create-handler';
import { checkColorToken, checkPlainColors } from './fill';
import { checkFontNames, warnValue } from './read-groups';
import { withUnit } from './shared';

const CACHE: Record<string, StyleHandler> = {};

/** Warns about a value that goes to the page as it is, where CSS drops it. */
function checkValue(
  name: string,
  cssName: string,
  value: StyleValue,
  { groups, output }: ProcessedStyle,
): void {
  checkInDevEnv(() => {
    if (!output) return;

    if (/^grid-template-(columns|rows)$/.test(cssName)) {
      readSigns(output, (sign) => {
        if (sign === ',') warnValue(name, value, 'this style reads no comma.');
        if (sign === '/') {
          warnValue(
            name,
            value,
            'this style reads no slash. Write a space instead.',
          );
        }
      });
      return;
    }
    if (!cssName.startsWith('--')) return;

    // Such as `$transition`, which Tasty defines as a time.
    const [, type] =
      /^<(number|length|length-percentage|angle|time)>$/.exec(
        getEffectivePropertiesByName().get(cssName)?.syntax ?? '',
      ) ?? [];
    const css = output.replace(/ !important$/, '');
    const shown = inferSyntaxFromValue(css)?.syntax;
    if (
      type &&
      (groups.length > 1 ||
        groups[0].all.length > (css === output ? 1 : 2) ||
        (shown && !shown.includes(type)) ||
        (/^[a-z-]+$/i.test(css) && !CSS_WIDE_KEYWORDS.has(css)))
    ) {
      warnValue(
        name,
        value,
        `this property takes one <${type}>. The browser ignores the value.`,
      );
    }
  });
}

export function createStyle(
  styleName: string,
  cssStyle?: string,
  converter?: (styleValue: string | number | true) => string | undefined,
) {
  const key = `${styleName}.${cssStyle ?? ''}`;

  if (!CACHE[key]) {
    const styleHandler = (styleMap: StyleValueStateMap): CSSMap | null => {
      let styleValue = styleMap[styleName];

      if (styleValue == null || styleValue === false) return null;

      let finalCssStyle: string;
      const isColorToken =
        !cssStyle && typeof styleName === 'string' && styleName.startsWith('#');

      if (isColorToken) {
        finalCssStyle = `--${normalizeDslName(styleName.slice(1))}-color`;
      } else if (!cssStyle && styleName[0] === '$') {
        // A `$name` key names a custom property, so it keeps its case rather than
        // being kebab-cased — `$myVar` has to reach the same `--myVar` that
        // `$myVar` in a value references.
        finalCssStyle = `--${normalizeDslName(styleName.slice(1))}`;
      } else {
        finalCssStyle = cssStyle || toSnakeCase(styleName);
      }

      if (isColorToken) {
        const normalized = normalizeColorTokenValue(styleValue);
        if (normalized === null) return null;
        styleValue = normalized;
      }

      if (converter) {
        const converted = converter(styleValue as string | number | true);

        if (converted) {
          styleValue = converted;
        } else if (typeof styleValue !== 'string') {
          // A converter declining a non-string value leaves nothing to emit —
          // `true` and numbers have no meaningful CSS serialization on their
          // own. Strings are already valid CSS, so they pass through untouched.
          return null;
        }
      }

      const processed = parseStyle(
        withUnit(finalCssStyle, styleValue as StyleValue),
      );

      if (
        typeof styleValue === 'string' &&
        finalCssStyle.startsWith('--') &&
        finalCssStyle.endsWith('-color') &&
        !isOpaqueColor(processed)
      ) {
        styleValue = styleValue.trim();

        // The color is emitted as the parser resolved it: a `#token` or fallback
        // chain becomes its `var()` chain, a color function keeps its expanded
        // tokens, a literal or keyword passes through as authored. Nothing needs
        // rewriting into a particular color space — opacity is applied with
        // `color-mix()`, which the browser resolves against whatever the value
        // turns out to be.
        const { color } = parseColor(styleValue, true);
        if (!color) checkColorToken(styleName, styleValue, processed);
        return { [finalCssStyle]: color ?? '' };
      }

      checkPlainColors(styleName, finalCssStyle, styleValue);
      checkInDevEnv(() => {
        // The fonts of the presets and of `font` are tokens.
        if (/^--(font-(sans|mono)|.*font-family)$/.test(finalCssStyle)) {
          checkFontNames(styleName, styleValue);
        }
      });
      checkValue(styleName, finalCssStyle, styleValue as StyleValue, processed);

      return { [finalCssStyle]: processed.output };
    };

    CACHE[key] = createHandler([styleName], styleHandler);
  }

  return CACHE[key];
}

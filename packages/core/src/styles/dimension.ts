import { CSS_WIDE_KEYWORDS } from '../parser/const';
import type { StyleValue } from '../utils/styles';
import { checkInDevEnv } from '../utils/warnings';
import { readGroups, warnValue } from './read-groups';
import type { ValueSyntax } from './read-groups';
import { resolveDefaultValue } from './shared';

const SIZE_SYNTAX: ValueSyntax = {
  values: 3,
  words: { min: 1, max: 1, fixed: 1 },
};
const MIN_SYNTAX: ValueSyntax = { default: 'initial', values: 1 };
const MAX_SYNTAX: ValueSyntax = { ...MIN_SYNTAX, words: { none: 0 } };

/** `min` with no value; resolved through the parser so it follows the unit. */
const DEFAULT_MIN_SIZE = '1x';
const DEFAULT_MAX_SIZE = '100%';

/**
 * `stretch` as a fallback chain, emitted as one declaration per entry: engines
 * keep the last one they support, so the standard keyword goes last and the
 * prefixed forms cover engines that predate it. Firefox 146 and later read both
 * prefixed forms, and `-moz-available` does nothing for a height there.
 */
const STRETCH_FALLBACKS = [
  '-moz-available',
  '-webkit-fill-available',
  'stretch',
];

interface DimensionProps {
  value?: StyleValue;
  min?: StyleValue;
  max?: StyleValue;
}

/**
 * Creates a dimension style handler for a physical or logical size.
 *
 * Supports:
 * - Main dimension prop (width/height) with syntax for min/max
 * - Separate min/max props (minWidth/maxWidth or minHeight/maxHeight)
 *
 * Priority: Individual min/max props override values from main prop syntax.
 * Without the main prop, they set nothing else.
 */
export function dimensionStyle(
  name: 'width' | 'height' | 'block-size' | 'inline-size',
) {
  const minStyle = `min-${name}`;
  const maxStyle = `max-${name}`;

  return ({ value, min, max }: DimensionProps) => {
    const [group] = value === true ? [] : readGroups(name, value, SIZE_SYNTAX);
    const [minGroup] = readGroups(minStyle, min, MIN_SYNTAX);
    const [maxGroup] = readGroups(maxStyle, max, MAX_SYNTAX);

    if (!group && !minGroup && !maxGroup && value !== true) return null;

    // The main style sets both limits, also one that it doesn't name.
    const styles: Record<string, string | string[]> =
      group || value === true
        ? { [name]: 'auto', [minStyle]: 'initial', [maxStyle]: 'initial' }
        : {};

    if (group) {
      const { mods, values } = group;

      if (mods.includes('fixed')) {
        const size = values[0] ?? 'max-content';
        styles[name] = styles[minStyle] = styles[maxStyle] = size;
      }
      if (mods.includes('min')) {
        styles[minStyle] = values[0] ?? resolveDefaultValue(DEFAULT_MIN_SIZE);
      }
      if (mods.includes('max')) {
        styles[maxStyle] = values[0] ?? DEFAULT_MAX_SIZE;
      }

      if (!mods.some((mod) => SIZE_SYNTAX.words?.[mod])) {
        if (values.length === 2 || values.length === 3) {
          styles[minStyle] = values[0];
          if (values.length === 3) styles[name] = values[1];
          styles[maxStyle] = values[values.length - 1];
        } else {
          styles[name] = values[0];

          // A CSS-wide keyword is for the limits too.
          if (CSS_WIDE_KEYWORDS.has(group.output)) {
            styles[minStyle] = styles[maxStyle] = values[0];
          }
        }
      }

      checkInDevEnv(() => {
        if (styles[maxStyle] === 'auto') {
          warnValue(name, value, 'the maximum can\'t be "auto".');
        }
      });
    }

    // The styles of a limit win over the limits in the main style.
    if (minGroup) styles[minStyle] = minGroup.values[0];
    if (maxGroup) styles[maxStyle] = maxGroup.values[0] ?? 'none';

    for (const property in styles) {
      if (styles[property] === 'stretch') styles[property] = STRETCH_FALLBACKS;
    }
    return styles;
  };
}

import { NUMBER } from '../parser/const';
import { Lru } from '../parser/lru';
import { checkInDevEnv, warnOnceInDevBuild } from '../utils/warnings';
import type { StyleDetails } from '../parser/types';

const clamp = (value: number, min: number, max: number): number =>
  Math.max(Math.min(value, max), min);

const RE_ANGLE = new RegExp(`^(${NUMBER})(deg|turn|rad)?$`);
const RE_FACTOR = new RegExp(`^(${NUMBER})%?$`);

/**
 * Parse an angle value with optional unit.
 * Supports: deg, turn, rad, or unitless (treated as degrees).
 */
const parseAngle = (value: string): number => {
  const match = value.match(RE_ANGLE);
  if (!match) return 0;

  const num = parseFloat(match[1]);
  const unit = match[2];

  switch (unit) {
    case 'turn':
      return num * 360;
    case 'rad':
      return (num * 180) / Math.PI;
    case 'deg':
    default:
      return num;
  }
};

/**
 * Parse a percentage value (e.g., "50%") to a 0-1 range. A unitless number is
 * read as the factor it already looks like, so `okhsl(280 .8 .52)` and
 * `okhsl(280 80% 52%)` are the same color.
 */
const parsePercentage = (value: string): number => {
  const match = value.match(RE_FACTOR);
  if (!match) return 0;

  const num = parseFloat(match[1]);
  return value.includes('%') ? num / 100 : num;
};

/**
 * Creates a color function handler for the tasty parser.
 *
 * A color function is a custom `functions` entry that converts its arguments
 * to an `rgb(...)` string (an already-supported color), so it needs no special
 * core integration — registering it as a parse function is enough.
 *
 * @param name The name of the color function (e.g., 'okhsl', 'okhst')
 * @param convert Converts the parsed first three channel values (after angle/
 *   percent normalization) to sRGB `[r, g, b]` in the 0-1 range
 * @param label Optional diagnostic label shown in dev warnings when the wrong
 *   number of arguments is supplied (e.g., 'H S L'). Has no effect on parsing
 *   or output.
 */
export function createColorFunc(
  name: string,
  convert: (h: number, c2: number, c3: number) => [number, number, number],
  label?: string,
): (groups: StyleDetails[]) => string {
  const conversionCache = new Lru<string, string>(500);

  return (groups: StyleDetails[]): string => {
    const group = groups[0];
    const tokens = group?.parts[0]?.all ?? [];

    if (tokens.length < 3) {
      checkInDevEnv(() => {
        const args = group?.output ?? '';
        warnOnceInDevBuild(
          `${name}:${args}`,
          `${name}(${args}): expected 3 values${label ? ` (${label})` : ''}.`,
        );
      });

      return 'rgb(0% 0% 0%)';
    }

    // It would be 0, which gives another color.
    checkInDevEnv(() => {
      const unread = tokens
        .slice(0, 3)
        .find(
          (raw, i) =>
            !(i ? RE_FACTOR : RE_ANGLE).test(raw) &&
            raw.toLowerCase() !== 'none',
        );
      if (unread) {
        warnOnceInDevBuild(
          `${name}:${group.output}`,
          `${name}(${group.output}): "${unread}" counts as 0. Tasty computes ` +
            'this color before the browser knows a token or a calc(), so write ' +
            'a number.',
        );
      }
    });

    // A *unitless* channel above 1 cannot be a factor, so it is a missing `%`.
    // Clamping it quietly is the worst outcome: `okhsl(280 80 52)` renders as
    // white, which looks like a color rather than like a mistake. `150%` is
    // over-saturation, which legitimately clamps.
    checkInDevEnv(() => {
      const misscaled = tokens
        .slice(1, 3)
        .filter((raw) => !raw.includes('%') && parsePercentage(raw) > 1);

      if (misscaled.length) {
        warnOnceInDevBuild(
          `${name}:${group.output}`,
          `${name}(${group.output}): channels are factors (0-1) or percentages, so ` +
            `${misscaled.map((v) => `"${v}"`).join(' and ')} ` +
            `${misscaled.length > 1 ? 'clamp' : 'clamps'} to 1. Add the ` +
            `missing "%", or write the value as a 0-1 number.`,
        );
      }
    });

    const alpha = group.parts[1]?.output;

    const cacheKey =
      tokens.slice(0, 3).join(' ') + (alpha ? ` / ${alpha}` : '');
    const cached = conversionCache.get(cacheKey);
    if (cached) return cached;

    const h = parseAngle(tokens[0]);
    const c2 = parsePercentage(tokens[1]);
    const c3 = parsePercentage(tokens[2]);

    const [r, g, b] = convert(h, clamp(c2, 0, 1), clamp(c3, 0, 1));

    const format = (n: number): string => {
      const pct = n * 100;
      return parseFloat(pct.toFixed(1)).toString() + '%';
    };

    const result = alpha
      ? `rgb(${format(r)} ${format(g)} ${format(b)} / ${alpha})`
      : `rgb(${format(r)} ${format(g)} ${format(b)})`;

    conversionCache.set(cacheKey, result);
    return result;
  };
}

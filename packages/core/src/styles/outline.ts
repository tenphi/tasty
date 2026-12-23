import { CSS_WIDE_KEYWORDS } from '../parser/const';
import { parseStyle, resolveCustomProperties } from '../utils/styles';
import { BORDER_STYLES } from './const';
import { createHandler } from './create-handler';
import { assignLineSlots, resolveDefaultValue } from './shared';

interface OutlineStyleProps {
  outline?: string | boolean | number;
  outlineOffset?: string | number | boolean;
}

/**
 * Generates CSS for outline property with optional offset.
 *
 * Syntax:
 * - `outline="2px solid #red"` - outline only
 * - `outline="2px solid #red / 4px"` - outline with offset (slash separator)
 * - `outline="2px / 4px"` - width with offset (simpler form)
 * - `outline={true}` - default 1ow solid outline
 * - `outlineOffset="4px"` - offset as separate prop (can be combined with outline)
 *
 * Priority: the outlineOffset prop takes precedence over the slash syntax in
 * outline, as `minWidth` does over `width: 'min …'`.
 *
 * @return CSS properties for outline and optionally outline-offset
 */
function handleOutline({ outline, outlineOffset }: OutlineStyleProps) {
  const result: Record<string, string> = {};

  // Handle outline (0 is valid - means no outline)
  if (outline != null && outline !== false) {
    if (typeof outline === 'string' && CSS_WIDE_KEYWORDS.has(outline)) {
      result.outline = outline;
    } else {
      let outlineValue: string | boolean | number = outline;
      if (outline === true) outlineValue = '1ow';
      if (outline === 0) outlineValue = '0';

      const processed = parseStyle(String(outlineValue));
      const group = processed.groups[0];

      if (group) {
        const { parts } = group;
        const outlinePart = parts[0] ?? { values: [], mods: [], colors: [] };
        const offsetPart = parts[1];
        let lineStyle: string | undefined;

        for (const mod of outlinePart.mods) {
          if ((BORDER_STYLES as readonly string[]).includes(mod)) {
            lineStyle = mod;
            break;
          }
        }

        const slots = assignLineSlots(
          outlinePart.values,
          lineStyle,
          outlinePart.colors[0],
        );

        // The same `1ow` as `outline: true`, so `'dotted'` follows the unit.
        const value = outlinePart.values[0] || resolveDefaultValue('1ow');
        const type = slots.style || 'solid';
        const outlineColor = slots.color || 'var(--outline-color)';

        result.outline = `${value} ${type} ${outlineColor}`;

        if (offsetPart?.values[0]) {
          result['outline-offset'] = offsetPart.values[0];
        }
      }
    }
  }

  // Handle outlineOffset prop: it wins over the offset of the slash syntax.
  // A boolean names no offset: `false` sets nothing, as it does for `outline`,
  // and there is no default offset for `true` to stand for. An empty string
  // leaves a slash offset in place.
  if (outlineOffset != null && typeof outlineOffset !== 'boolean') {
    const offsetValue =
      typeof outlineOffset === 'number' ? `${outlineOffset}px` : outlineOffset;
    const processed = parseStyle(offsetValue);
    const offset =
      processed.groups[0]?.values[0] || resolveCustomProperties(offsetValue);

    if (offset.trim() || result['outline-offset'] === undefined) {
      result['outline-offset'] = offset;
    }
  }

  return result.outline === undefined && result['outline-offset'] === undefined
    ? null
    : result;
}

export const outlineStyle = createHandler(
  ['outline', 'outlineOffset'],
  handleOutline,
);

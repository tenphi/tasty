import { CSS_WIDE_KEYWORDS } from '../parser/const';
import { parseStyle, resolveCustomProperties } from '../utils/styles';

import { createHandler } from './create-handler';

interface DisplayStyleProps {
  display?: string;
  hide?: boolean;
  textOverflow?: string | boolean;
  whiteSpace?: string;
}

/** The truncation mode a `textOverflow` value asks for, if any. */
function textOverflowMode(
  textOverflow: unknown,
): { mode: 'ellipsis' | 'clip'; clampPart?: { values: string[] } } | null {
  if (textOverflow == null || typeof textOverflow === 'boolean') return null;

  const group = parseStyle(String(textOverflow)).groups[0];
  const modePart = group?.parts[0];

  if (modePart?.mods.includes('ellipsis')) {
    return { mode: 'ellipsis', clampPart: group.parts[1] };
  }
  if (modePart?.mods.includes('clip')) {
    return { mode: 'clip', clampPart: group.parts[1] };
  }

  return null;
}

/**
 * Whether a `textOverflow` value truncates (`ellipsis` or `clip`, with or
 * without a line clamp), and so needs `overflow: hidden`. The overflow handler
 * (`overflowStyle`) reads it: it writes `overflow`, this handler doesn't.
 */
export function textOverflowTruncates(textOverflow: unknown): boolean {
  return textOverflowMode(textOverflow) !== null;
}

/**
 * Process textOverflow into CSS properties for truncation/clamping.
 *
 * - `ellipsis` — single-line truncation with ellipsis
 * - `ellipsis / 3` — multi-line clamping (3 lines) with ellipsis
 * - `clip` — single-line truncation with clip
 * - `clip / 2` — multi-line clip (2 lines)
 * - a CSS-wide keyword, such as `inherit` — as it is, and `true` is `initial`
 *
 * The `overflow: hidden` truncation needs comes from the overflow handler.
 */
function applyTextOverflow(
  result: Record<string, string | number>,
  textOverflow: string | boolean,
  whiteSpace?: string,
): void {
  const truncation = textOverflowMode(textOverflow);

  if (!truncation) {
    const keyword =
      textOverflow === true ? 'initial' : parseStyle(textOverflow).output;

    if (CSS_WIDE_KEYWORDS.has(keyword)) result['text-overflow'] = keyword;

    return;
  }

  const { mode, clampPart } = truncation;

  let clamp = 1;

  if (clampPart?.values[0]) {
    const parsed = parseInt(clampPart.values[0], 10);

    if (!isNaN(parsed) && parsed > 0) {
      clamp = parsed;
    }
  }

  result['text-overflow'] = mode;

  if (clamp === 1) {
    result['white-space'] = whiteSpace || 'nowrap';
  } else {
    result['display'] = '-webkit-box';
    result['-webkit-box-orient'] = 'vertical';
    result['-webkit-line-clamp'] = clamp;
    result['line-clamp'] = clamp;
    result['white-space'] = whiteSpace || 'initial';
  }
}

/**
 * Handles display, hide, textOverflow, and whiteSpace styles: one handler,
 * because they write the same CSS properties (`display`, `white-space`) with
 * priorities between them. `overflow`, which truncation also needs, is the
 * overflow handler's (`overflowStyle`): it reads `textOverflow`.
 *
 * Priority:
 * 1. `hide` takes precedence (display: none)
 * 2. Multi-line `textOverflow` forces display: -webkit-box
 * 3. Single-line `textOverflow` defaults white-space to nowrap
 * 4. Explicit `whiteSpace` overrides the default from `textOverflow`
 */
function handleDisplay({
  display,
  hide,
  textOverflow,
  whiteSpace,
}: DisplayStyleProps) {
  const result: Record<string, string | number> = {};

  // Resolved once up front: `applyTextOverflow` emits `whiteSpace` as the
  // clamp's `white-space` too, so substituting only at the branch below would
  // still leak the raw reference through the truncation path.
  const whiteSpaceValue = whiteSpace
    ? resolveCustomProperties(whiteSpace)
    : whiteSpace;

  if (textOverflow != null && textOverflow !== false) {
    applyTextOverflow(result, textOverflow, whiteSpaceValue);
  }

  if (whiteSpaceValue && !result['white-space']) {
    result['white-space'] = whiteSpaceValue;
  }

  if (hide) {
    result['display'] = 'none';
  } else if (!result['display'] && display) {
    result['display'] = resolveCustomProperties(display);
  }

  return result['text-overflow'] || result['white-space'] || result['display']
    ? result
    : null;
}

export const displayStyle = createHandler(
  ['display', 'hide', 'textOverflow', 'whiteSpace'],
  handleDisplay,
);

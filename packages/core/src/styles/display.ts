import { resolveCustomProperties } from '../utils/styles';
import type { StyleValue } from '../utils/styles';
import { checkInDevEnv } from '../utils/warnings';

import { createHandler } from './create-handler';
import { readGroups, warnValue } from './read-groups';
import type { ValueSyntax } from './read-groups';

interface DisplayStyleProps {
  display?: string;
  hide?: boolean | string;
  textOverflow?: string | boolean;
  whiteSpace?: string;
}

const TEXT_OVERFLOW_SYNTAX: ValueSyntax = {
  default: 'ellipsis',
  words: { ellipsis: 0, clip: 0 },
  slash: 'number of lines',
};

/**
 * The value for `text-overflow`, and how many lines it leaves when it truncates:
 * with `ellipsis` or `clip`. The number is after a slash: `ellipsis / 3`.
 */
function readTextOverflow(
  textOverflow: StyleValue,
): { css: string; lines?: number | string } | null {
  const [group] = readGroups(
    'textOverflow',
    textOverflow,
    TEXT_OVERFLOW_SYNTAX,
  );
  if (!group) return null;

  const [{ mods, all, output }, linesPart] = group.parts;
  const mode = ['ellipsis', 'clip'].find((word) => mods.includes(word));
  const count = linesPart?.values[0];

  checkInDevEnv(() => {
    let problem: string | undefined;
    if (all.some((word) => /^\d/.test(word))) {
      problem =
        'write the number of lines after a slash, such as "ellipsis / 3".';
    } else if (mode && all.length > 1) {
      problem = 'this style takes one word: "ellipsis" or "clip".';
    } else if (count && !mode) {
      problem = 'only "ellipsis" and "clip" take a number of lines.';
    } else if (count && !/^[1-9]\d*$|\)$/.test(count)) {
      problem =
        'the number of lines is a whole number, such as "ellipsis / 3".';
    }
    if (problem) warnValue('textOverflow', textOverflow, problem);
  });

  if (!mode) return { css: output };
  if (count?.endsWith(')')) return { css: mode, lines: count };

  const lines = parseInt(count ?? '', 10);
  return { css: mode, lines: lines > 0 ? lines : 1 };
}

/**
 * Whether a `textOverflow` value truncates (`ellipsis` or `clip`, with or
 * without a line clamp), and so needs `overflow: hidden`. The overflow handler
 * (`overflowStyle`) reads it: it writes `overflow`, this handler doesn't.
 */
export function textOverflowTruncates(textOverflow: StyleValue): boolean {
  return !!readTextOverflow(textOverflow)?.lines;
}

/**
 * Process textOverflow into CSS properties for truncation/clamping.
 *
 * - `ellipsis`, or `true` — single-line truncation with ellipsis
 * - `ellipsis / 3` — multi-line clamping (3 lines) with ellipsis
 * - `clip` — single-line truncation with clip
 * - `clip / 2` — as `ellipsis / 2`: browsers draw the ellipsis of a clamp in any case
 * - a CSS-wide keyword, such as `inherit`, or a string — as it is
 *
 * The `overflow: hidden` truncation needs comes from the overflow handler.
 */
function applyTextOverflow(
  result: Record<string, string | number>,
  textOverflow: StyleValue,
  whiteSpace?: string,
): void {
  const parsed = readTextOverflow(textOverflow);
  if (!parsed) return;

  const { css, lines } = parsed;
  result['text-overflow'] = css;

  if (lines === 1) {
    result['white-space'] = whiteSpace || 'nowrap';
  } else if (lines) {
    result['display'] = '-webkit-box';
    result['-webkit-box-orient'] = 'vertical';
    result['-webkit-line-clamp'] = lines;
    result['line-clamp'] = lines;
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

  applyTextOverflow(result, textOverflow, whiteSpaceValue);

  if (whiteSpaceValue && !result['white-space']) {
    result['white-space'] = whiteSpaceValue;
  }

  if (hide) {
    checkInDevEnv(() => {
      if (typeof hide === 'string') {
        warnValue(
          'hide',
          hide,
          /^(true|false)$/.test(hide)
            ? `write ${hide} without quotes.`
            : 'this style takes true or false. Write a state as a key: ' +
                `hide: { '${hide}': true }.`,
        );
      }
    });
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

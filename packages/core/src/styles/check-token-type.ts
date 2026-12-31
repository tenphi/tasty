import { GTKEY_PROPERTIES } from '../config-state';
import type { PropertyDefinition } from '../injector/types';
import { CSS_WIDE_KEYWORDS } from '../parser/const';
import type { ProcessedStyle } from '../parser/types';
import { inferSyntaxFromValue } from '../properties';
import { DEFAULT_PROPERTIES } from '../properties/defaults';
import type { StyleValue } from '../utils/styles';
import { checkInDevEnv } from '../utils/warnings';

import { warnValue } from './read-groups';

/**
 * Warns about a value of another type than its property has, such as
 * `$transition`, which Tasty defines as a time.
 */
export function checkTokenType(
  key: string,
  value: StyleValue,
  { groups, output }: ProcessedStyle,
): void {
  checkInDevEnv(() => {
    const configured = (globalThis as Record<string, unknown>)[
      GTKEY_PROPERTIES
    ] as Record<string, PropertyDefinition> | undefined;
    const { syntax } = configured?.[key] ?? DEFAULT_PROPERTIES[key] ?? {};
    const [, type] =
      /^<(number|length|length-percentage|angle|time)>$/.exec(syntax ?? '') ??
      [];
    if (!type || !output) return;

    const css = output.replace(/ !important$/, '');
    const shown = inferSyntaxFromValue(css)?.syntax;
    if (
      groups.length > 1 ||
      groups[0].all.length > (css === output ? 1 : 2) ||
      (shown && !shown.includes(type)) ||
      (type === 'length' && css.endsWith('%')) ||
      // Only a length can be a zero without a unit.
      ((type === 'time' || type === 'angle') && +css === 0) ||
      (/^[a-z-]+$/i.test(css) && !CSS_WIDE_KEYWORDS.has(css))
    ) {
      warnValue(
        key,
        value,
        `this property takes one <${type}>. The browser ignores the value.`,
      );
    }
  });
}

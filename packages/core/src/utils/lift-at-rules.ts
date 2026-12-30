import type { Styles } from '../styles/types';

import { isSelector } from './is-selector';
import { isStateMap } from './read-state-map';

/**
 * Copies the at-rules of the sub-elements, such as `@keyframes`, to the root:
 * their names are for the whole page, and only the root is read.
 *
 * @param resolve - Changes the styles of the root and of each sub-element
 * @returns The same object, if there is nothing to change
 */
export function liftAtRules(
  styles: Styles,
  resolve?: (styles: Styles) => Styles,
): Styles {
  let result = resolve ? resolve(styles) : styles;

  // Every render comes here. `for…in` makes no array of the keys.
  for (const key in styles) {
    const nested = styles[key];
    if (!isSelector(key) || !nested || typeof nested !== 'object') continue;

    const resolved = liftAtRules(nested as Styles, resolve);
    if (resolved !== nested) {
      if (result === styles) result = { ...styles };
      result[key] = resolved;
    }
    for (const name in resolved) {
      const rules = resolved[name];
      if (name[0] !== '@' || !isStateMap(rules)) continue;
      if (result === styles) result = { ...styles };
      result[name] = { ...rules, ...(result[name] as object) } as Styles;
    }
  }

  return result;
}

import { DEFAULT_STATE, FLOOR_STATE, OLD_DEFAULT_STATE } from './state-map';
import { checkInDevBuild, warnOnceInDevBuild } from './warnings';

/** The value of a state that is taken from the styles below. */
export const INHERIT_VALUE = '@inherit';

/** Whether a value is a state map: an object, but not an array. */
export function isStateMap(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Whether a key is a state, not the default state or the fallback floor. */
function isNamed(key: string): boolean {
  return /[^_]/.test(key);
}

/**
 * Returns the state map of the style `styleName` with the keys of Tasty 4, and
 * without the states that are not there: `undefined` is a state that isn't
 * written, and a state map can't be the value of a state.
 */
export function readStateMap<T>(
  map: Record<string, T>,
  styleName: string,
): Record<string, T> {
  return dropStates(renameOldKeys(map, styleName), (value, key) => {
    if (value === undefined) return true;
    // `@keyframes` and the like merge as a state map does, but hold objects.
    if (!isStateMap(value) || styleName[0] === '@') return false;

    checkInDevBuild(() => {
      const nested = Object.keys(value).find(isNamed) ?? 'focused';
      const states = isNamed(key) ? `${key} & ${nested}` : nested;
      warnOnceInDevBuild(
        `nested-state-map:${styleName}:${key}`,
        `The state "${key}" of "${styleName}" has a state map as its value. ` +
          `Tasty ignores it. Write each state as a key of its own: ` +
          `"${states}".`,
      );
    });
    return true;
  });
}

/**
 * `readStateMap()` for a map with no styles below it. A `null` has no state to
 * remove there, and an `'@inherit'` has nothing to take.
 */
export function readWholeStateMap<T>(
  map: Record<string, T>,
  styleName: string,
): Record<string, T> {
  return dropStates(
    readStateMap(map, styleName),
    (value, key) => value === null || isLostInherit(value, styleName, key),
  );
}

/** Whether a value is an `'@inherit'`, where there is nothing to take. Warns. */
export function isLostInherit(
  value: unknown,
  styleName: string,
  stateKey?: string,
): boolean {
  if (value !== INHERIT_VALUE) return false;

  checkInDevBuild(() =>
    warnOnceInDevBuild(
      `inherit:${styleName}:${stateKey}`,
      stateKey === undefined
        ? `"${styleName}" has the value '@inherit'. It works only for a state ` +
            `in a state map. Tasty ignores the style.`
        : `The state "${stateKey}" of "${styleName}" has the value '@inherit', ` +
            `but the styles below have no such state. Tasty ignores it.`,
    ),
  );
  return true;
}

/** The map without some states. The same map when it has none of them. */
export function dropStates<T>(
  map: Record<string, T>,
  isDropped: (value: T, key: string) => boolean,
): Record<string, T> {
  let kept: Record<string, T> | undefined;
  for (const key of Object.keys(map)) {
    if (isDropped(map[key], key)) {
      kept ??= { ...map };
      delete kept[key];
    }
  }
  return kept ?? map;
}

/**
 * A package that an app installs can still have styles for Tasty 3. Those with
 * a `''` are clear, so all of 4.x reads them, with one warning for the page: a
 * package can have hundreds. A lone `_` can't be told from a default of Tasty 4.
 */
function renameOldKeys<T>(
  map: Record<string, T>,
  styleName: string,
): Record<string, T> {
  if (!(OLD_DEFAULT_STATE in map)) return map;

  warnOnceInDevBuild(
    'old-default-state',
    `The style "${styleName}" has the state key "" of Tasty 3. In Tasty 4 the ` +
      `default state is "_", and the fallback floor is "__". Run ` +
      `\`npx tastyle migrate\` on your code. If the style comes from a package, ` +
      `update the package. Tasty reports only the first such style:`,
    // Its values are what a person can search for, in a package too.
    [map],
  );

  const result: Record<string, T> = {};
  for (const key of Object.keys(map)) {
    const newKey =
      key === OLD_DEFAULT_STATE
        ? DEFAULT_STATE
        : key === DEFAULT_STATE
          ? FLOOR_STATE
          : key;
    result[newKey] = map[key];
  }
  return result;
}

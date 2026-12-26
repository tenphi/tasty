import { DEFAULT_STATE, FLOOR_STATE, OLD_DEFAULT_STATE } from './state-map';
import { warnOnceInDevBuild } from './warnings';

/**
 * Returns the state map of the style `styleName` with the keys of Tasty 4.
 *
 * A package that an app installs can still have styles for Tasty 3. Those with
 * a `''` are clear, so all of 4.x reads them, with one warning for the page: a
 * package can have hundreds. A lone `_` can't be told from a default of Tasty 4.
 */
export function readStateMap<T>(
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

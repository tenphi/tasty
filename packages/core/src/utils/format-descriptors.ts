import { breaksCSS } from '../parser/classify';

import { toSnakeCase } from './string';

/**
 * The declarations of an at-rule such as `@font-face`, in the order of `names`.
 * Its values are plain CSS, so one that breaks the CSS after it is left out.
 */
export function formatDescriptors<T>(
  names: readonly (keyof T & string)[],
  descriptors: T,
): string {
  return names
    .filter(
      (name) =>
        descriptors[name] !== undefined &&
        !breaksCSS(String(descriptors[name])),
    )
    .map((name) => `${toSnakeCase(name)}: ${descriptors[name]};`)
    .join(' ');
}

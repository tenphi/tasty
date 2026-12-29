/**
 * A number is in pixels where CSS needs a length, and stays a number where CSS
 * takes one. Only the browser knows which properties are which, so this tries
 * every property that it has. `numbers.test.ts` has the places of a number.
 */
import { toSnakeCase } from '../utils/string';
import type { CSSMap } from '../utils/styles';

import { getStyleHandlers } from './predefined';

const element = document.createElement('div');

/** The names of all CSS properties, as styles have them. */
const STYLE_NAMES: string[] = [];
for (const name in element.style) {
  const styleName = name.replace(/^webkit/, 'Webkit');
  if (CSS.supports(toSnakeCase(styleName), 'inherit')) {
    STYLE_NAMES.push(styleName);
  }
}

/** What the browser reads in a value, or nothing if it is not valid. */
function read(cssName: string, value: string): string {
  document.body.append(element);
  element.style.cssText = `${cssName}: ${value}`;
  return element.style.length
    ? getComputedStyle(element).getPropertyValue(cssName)
    : '';
}

/** The `7` that Tasty writes for a style, with its unit. */
function write(styleName: string): string | undefined {
  const css = getStyleHandlers(styleName)
    .flatMap((handler) => handler({ [styleName]: 7 }) as CSSMap)
    .map((declarations) => JSON.stringify(declarations))
    .join();
  return /\b7(px)?\b/.exec(css)?.[0];
}

it('gives a number the unit that the property needs', () => {
  const wrong: Record<string, string | undefined> = {};

  for (const styleName of STYLE_NAMES) {
    // Its number is only how often to repeat, which animates nothing alone.
    if (/animation$/i.test(styleName)) continue;

    const cssName = toSnakeCase(styleName);
    const number = read(cssName, '7');
    const length = read(cssName, '7px');
    // Neither is valid, or both are the same length, as for `stroke-width`.
    if (number === length) continue;

    const written = write(styleName);
    if (written !== (number ? '7' : '7px')) wrong[styleName] = written;
  }

  expect(STYLE_NAMES.length).toBeGreaterThan(500);
  expect(wrong).toEqual({});
});

it.each<[string, string | number]>([
  ['gridColumns', 3],
  ['gridRows', 3],
  ['gridTemplate', 3],
  ['gridTemplate', '3'],
  ['gridTemplate', '3 / 2'],
])('gives a count of tracks that the browser reads: %s: %j', (name, value) => {
  const css = getStyleHandlers(name)[0]({ [name]: value }) as CSSMap;
  const [[cssName, tracks]] = Object.entries(css);

  expect(CSS.supports(cssName, String(tracks))).toBe(true);
});

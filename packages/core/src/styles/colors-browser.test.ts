/**
 * Which CSS properties take a color, and how many. Only the browser knows, so
 * this tries every property that it has with lists of colors: a warning is right
 * where the browser drops the value.
 */
import { disableDevWarnings, enableDevWarnings } from '../test/dev-env';
import { toSnakeCase } from '../utils/string';
import { resetStyleWarnings, setStyleWarningHandler } from '../utils/warnings';

import { createStyle } from './createStyle';
import { getStyleHandlers } from './predefined';

/** The properties for a color that Tasty has no style of its own for. */
const STYLE_NAMES: string[] = [];
for (const name in document.body.style) {
  const styleName = name.replace(/^webkit/, 'Webkit');
  const property = toSnakeCase(styleName);
  // `red` can also be a name, such as one of an animation.
  const isForColor =
    CSS.supports(property, '#abc') || CSS.supports(property, '#abc #abc');
  // A shorthand such as `columnRule` takes a width and a style too.
  if (
    isForColor &&
    !CSS.supports(property, 'red 1px') &&
    !CSS.supports(property, 'red none') &&
    getStyleHandlers(styleName)[0] === createStyle(styleName)
  ) {
    STYLE_NAMES.push(styleName);
  }
}

const VALUES = [
  ...[1, 2, 3, 4, 5].flatMap((count) => [
    Array(count).fill('red').join(' '),
    Array(count).fill('red').join(', '),
  ]),
  ...['red blue, red', 'none', 'context-fill', 'purle', 'red purle'],
  ...['4%', 'red 4%', '1px red', 'red, 4%', 'red / blue', 'red / 4%'],
];

/** The warnings by their keys: the console has one for each. */
const warnings = new Map<string, string>();
let restore: () => void;

beforeEach(() => {
  resetStyleWarnings();
  enableDevWarnings();
  restore = setStyleWarningHandler((key, message) =>
    warnings.set(key, message),
  );
});
afterEach(() => {
  restore();
  disableDevWarnings();
});

it('warns about the colors that the browser drops', () => {
  const wrong: string[] = [];

  for (const name of STYLE_NAMES) {
    for (const value of VALUES) {
      // No style says that a color is missing.
      if (name === 'scrollbarColor' && value === 'red') continue;

      warnings.clear();
      for (const handler of getStyleHandlers(name)) handler({ [name]: value });
      if (warnings.size !== (CSS.supports(toSnakeCase(name), value) ? 0 : 1)) {
        wrong.push(`${name}: ${value} (${[...warnings.values()]})`);
      }
    }
  }

  expect(STYLE_NAMES.length).toBeGreaterThan(25);
  expect(wrong).toEqual([]);
});

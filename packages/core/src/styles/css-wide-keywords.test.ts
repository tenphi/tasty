/**
 * A CSS-wide keyword works in every style. It is neither a size nor a color,
 * so each handler has to let it through, and CSS takes it only as the whole
 * value of a declaration: `padding: inherit 0` is invalid.
 */
import { CSS_WIDE_KEYWORDS } from '../parser/const';
import { renderStyles } from '../pipeline';

import { predefine } from './predefined';
import type { Styles } from './types';

/** The declarations of a styles object, as `[property, value]`. */
function declarationsOf(styles: Styles): [string, string][] {
  return renderStyles(styles, '.t')
    .flatMap((rule) => rule.declarations.split(';'))
    .filter((declaration) => declaration.trim())
    .map((declaration) => {
      const colon = declaration.indexOf(':');
      return [
        declaration.slice(0, colon).trim(),
        declaration.slice(colon + 1).trim(),
      ];
    });
}

/** The properties that get `keyword`. It must be alone in each value. */
function propertiesWith(keyword: string, styles: Styles): string[] {
  return declarationsOf(styles)
    .filter(([, value]) => value.split(/[\s,()]+/).includes(keyword))
    .map(([property, value]) => {
      expect(`${property}: ${value}`).toBe(`${property}: ${keyword}`);
      return property;
    });
}

// `hide` takes a boolean.
const STYLE_NAMES = Object.keys(predefine()).filter((name) => name !== 'hide');

describe.each([...CSS_WIDE_KEYWORDS])('%s', (keyword) => {
  it.each([...STYLE_NAMES, 'cursor', '$size', '#accent'])('in %s', (name) => {
    // `flow` needs a layout.
    const styles = { display: 'grid', [name]: keyword };

    expect(propertiesWith(keyword, styles)).not.toEqual([]);
  });
});

it.each<[Styles, string[]]>([
  [{ paddingTop: 'inherit' }, ['padding-top']],
  [{ padding: 'inherit top' }, ['padding-top']],
  [
    { margin: 'inherit', marginTop: '2x' },
    ['margin-right', 'margin-bottom', 'margin-left'],
  ],
  [{ margin: '1x, inherit left right' }, ['margin-right', 'margin-left']],
  [{ inset: 'inherit top' }, ['top']],
  [{ inset: '0', left: 'inherit' }, ['left']],
  [{ blockPadding: 'inherit start' }, ['padding-block-start']],
  [{ inlineInset: '1x, inherit end' }, ['inset-inline-end']],
  [{ border: 'inherit top' }, ['border-top']],
  [{ border: '1bw #accent, inherit left' }, ['border-left']],
  [{ blockBorder: 'inherit end' }, ['border-block-end']],
  [
    { radius: 'inherit top' },
    ['border-top-left-radius', 'border-top-right-radius'],
  ],
  [
    { radius: 'inherit 1r' },
    ['border-top-left-radius', 'border-bottom-right-radius'],
  ],
  [
    { radius: '1r inherit' },
    ['border-top-right-radius', 'border-bottom-left-radius'],
  ],
  [
    { radius: 'inherit 1r left' },
    ['border-top-left-radius', 'border-bottom-left-radius'],
  ],
  [
    { radius: 'inherit leaf' },
    ['border-top-right-radius', 'border-bottom-left-radius'],
  ],
  [
    { radius: '1r inherit leaf' },
    ['border-top-left-radius', 'border-bottom-right-radius'],
  ],
  [{ outline: 'inherit / 2px' }, ['outline']],
  [{ width: 'min inherit' }, ['min-width']],
  [{ gap: 'inherit 1x', display: 'grid' }, ['row-gap']],
])('in a part of a value: %o', (styles, properties) => {
  expect(propertiesWith('inherit', styles)).toEqual(properties);
});

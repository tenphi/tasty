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

// `padding: 16px inherit` is invalid CSS, so each side is a declaration.
it.each<[Styles, string]>([
  [
    { padding: '2x inherit' },
    'padding-top: 16px; padding-right: inherit; padding-bottom: 16px; padding-left: inherit;',
  ],
  [
    { margin: '1x, inherit left right' },
    'margin-top: 8px; margin-right: inherit; margin-bottom: 8px; margin-left: inherit;',
  ],
  [
    { margin: '1x', marginTop: 'inherit' },
    'margin-top: inherit; margin-right: 8px; margin-bottom: 8px; margin-left: 8px;',
  ],
  [{ inset: '0 inherit' }, 'top: 0; right: inherit; bottom: 0; left: inherit;'],
  [
    { scrollMargin: '2x inherit' },
    'scroll-margin-top: 16px; scroll-margin-right: inherit; scroll-margin-bottom: 16px; scroll-margin-left: inherit;',
  ],
  [
    { scrollPadding: 'inherit top' },
    'scroll-padding-top: inherit; scroll-padding-right: 0; scroll-padding-bottom: 0; scroll-padding-left: 0;',
  ],
  [
    { radius: '1r inherit' },
    'border-top-left-radius: 6px; border-top-right-radius: inherit; border-bottom-right-radius: 6px; border-bottom-left-radius: inherit;',
  ],
  [
    { border: '1bw #a, inherit top' },
    'border-top: inherit; border-right: 1px solid var(--a-color); border-bottom: 1px solid var(--a-color); border-left: 1px solid var(--a-color);',
  ],
  [
    { border: '1bw #a', borderTop: 'inherit' },
    'border: 1px solid var(--a-color); border-top: inherit;',
  ],
  [
    { blockPadding: '2x inherit' },
    'padding-block-start: 16px; padding-block-end: inherit;',
  ],
  [
    { inlineMargin: '2x, inherit end' },
    'margin-inline-start: 16px; margin-inline-end: inherit;',
  ],
  [
    { blockInset: 'inherit start' },
    'inset-block-start: inherit; inset-block-end: auto;',
  ],
  [
    { inlineScrollMargin: '2x inherit' },
    'scroll-margin-inline-start: 16px; scroll-margin-inline-end: inherit;',
  ],
  [
    { blockScrollPadding: '2x inherit' },
    'scroll-padding-block-start: 16px; scroll-padding-block-end: inherit;',
  ],
  [
    { inlineBorder: '1bw #a, inherit end' },
    'border-inline-start: 1px solid var(--a-color); border-inline-end: inherit;',
  ],
])('next to another value, on its own side: %o', (styles, css) => {
  expect(renderStyles(styles, '.t').map((rule) => rule.declarations)).toEqual([
    css,
  ]);
});

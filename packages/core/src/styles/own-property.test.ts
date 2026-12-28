/**
 * The style of one side or one limit has the name of a CSS property, and sets
 * only that property. Next to its base style (`padding` for `paddingTop`), it
 * changes one part of what that style sets.
 */
import { renderStyles } from '../pipeline';

import type { Styles } from './types';

function cssOf(styles: Styles): string[] {
  return renderStyles(styles, '.t').map(
    ({ selector, declarations }) => `&${selector.slice(2)} { ${declarations} }`,
  );
}

const toKebab = (name: string) =>
  name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

const SIDES = ['Top', 'Right', 'Bottom', 'Left'];
const LIMITS = ['Width', 'Height', 'BlockSize', 'InlineSize'].flatMap(
  (size) => [`min${size}`, `max${size}`],
);
const SIDE_STYLES = ['padding', 'margin', 'scrollMargin', 'scrollPadding']
  .flatMap((base) => SIDES.map((side) => base + side))
  .concat(SIDES.map((side) => side.toLowerCase()));

it.each([...LIMITS, ...SIDE_STYLES])('%s alone sets only itself', (name) => {
  expect(cssOf({ [name]: '2x' })).toEqual([`& { ${toKebab(name)}: 16px; }`]);
  expect(cssOf({ [name]: 'inherit' })).toEqual([
    `& { ${toKebab(name)}: inherit; }`,
  ]);
});

it.each<[Styles, string]>([
  [{ paddingTop: true, paddingLeft: 0 }, 'padding-top: 8px; padding-left: 0px'],
  [
    { marginLeft: 'auto', marginRight: 'auto' },
    'margin-right: auto; margin-left: auto',
  ],
  [{ minWidth: '1x', maxWidth: 'none' }, 'min-width: 8px; max-width: none'],
  [{ minHeight: true }, 'min-height: initial'],
  // No value is as no base.
  [{ padding: false, paddingTop: '2x' }, 'padding-top: 16px'],
  [{ width: '', maxWidth: '2x' }, 'max-width: 16px'],
  [
    { paddingTop: 0, paddingRight: '1x', paddingBottom: 0, paddingLeft: '1x' },
    'padding-top: 0px; padding-right: 8px; padding-bottom: 0px; padding-left: 8px',
  ],
])('without a base: %o', (styles, css) => {
  expect(cssOf(styles)).toEqual([`& { ${css}; }`]);
});

it.each<[Styles, string]>([
  [{ padding: '1x', paddingTop: '2x' }, 'padding: 16px 8px 8px 8px'],
  [{ margin: '1x bottom', marginTop: '2x' }, 'margin: 16px 0 8px 0'],
  [{ inset: '0 bottom', top: '1x' }, 'inset: 8px auto 0 auto'],
  [
    { width: '50%', maxWidth: '10x' },
    'width: 50%; min-width: initial; max-width: 80px',
  ],
  [
    { height: true, minHeight: '1x' },
    'height: auto; min-height: 8px; max-height: initial',
  ],
  // The form that resets the others.
  [{ padding: '1x top' }, 'padding: 8px 0 0 0'],
  [{ width: 'max 100%' }, 'width: auto; min-width: initial; max-width: 100%'],
])('with a base: %o', (styles, css) => {
  expect(cssOf(styles)).toEqual([`& { ${css}; }`]);
});

it('depends on the base of the same state', () => {
  expect(cssOf({ padding: { hovered: '1x' }, paddingTop: '2x' })).toEqual([
    '&:where([data-hovered]) { padding: 16px 8px 8px 8px; }',
    '&:where(:not([data-hovered])) { padding-top: 16px; }',
  ]);
  expect(
    cssOf({ width: { _: false, hovered: '5x' }, maxWidth: '10x' }),
  ).toEqual([
    '&:where(:not([data-hovered])) { max-width: 80px; }',
    '&:where([data-hovered]) { width: 40px; min-width: initial; max-width: 80px; }',
  ]);
});

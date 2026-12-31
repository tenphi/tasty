/** Queries that only a browser can tell to match. */

import { computeStyles } from '../compute-styles';
import { destroy } from '../injector';
import type { Styles } from '../styles/types';

function render(outer: Styles, key: string): string {
  const [parent, child] = [
    outer,
    { color: { _: 'red', [key]: 'green' } } as Styles,
  ].map((styles) => {
    const element = document.createElement('div');
    element.className = computeStyles(styles).className;
    return element;
  });
  parent.append(child);
  document.body.append(parent);
  return getComputedStyle(child).color;
}

const RED = 'rgb(255, 0, 0)';
const GREEN = 'rgb(0, 128, 0)';

afterEach(() => {
  destroy();
  document.body.replaceChildren();
});

it.each([
  ['$size', '2x'],
  ['$size', '1x 2x'],
  ['$size', '#purple'],
  ['$size', '(2x + 1px)'],
  ['$size', 'danger'],
  ['$size', '2XL'],
])('@(%s=%s) matches the same value of the property', (name, value) => {
  const outer = {
    [name]: value,
    '#purple': 'rgb(1 2 3)',
    $gap: '8px',
  } as Styles;

  expect(render(outer, `@(${name}=${value})`)).toBe(GREEN);
  expect(render(outer, `!@(${name}=${value})`)).toBe(RED);
  expect(render({ ...outer, [name]: '3x' }, `@(${name}=${value})`)).toBe(RED);
});

it.each([
  ['@media(screen)', GREEN],
  ['@media(print)', RED],
  ['!@media(print)', GREEN],
  ['@media(w > 1px) & !@media(print)', GREEN],
  ['@media(w > 1px) & @media(screen)', GREEN],
  ['@media(w > 1px) & @media(print)', RED],
  ['!(@media(w > 1px) & @media(print))', GREEN],
  ['@media((w > 1px) and (not (w > 99999px)))', GREEN],
  ['@media(99999px > w >= 1px)', GREEN],
  ['@((w > 1px) and ($kind=danger))', GREEN],
  ['@((w > 1px) and ($kind=other))', RED],
  ['!@((w > 1px) and ($kind=other))', GREEN],
  ['@supports((display: grid) and ($, :has(*)))', GREEN],
  ['@supports(not (display: grid))', RED],
])('%s', (key, color) => {
  expect(
    render(
      { containerType: 'inline-size', width: '200px', $kind: 'danger' },
      key,
    ),
  ).toBe(color);
});

it.each([
  // [what the container has, what the element inside of it has, the state above]
  [{ width: '500px' }, { $compact: '1' }, '@($compact)', '@(w < 200px)'],
  [
    { width: '500px', height: '100px', containerType: 'size' },
    { width: '100px', containerType: 'inline-size' },
    '@(w < 200px)',
    '@(h > 200px)',
  ],
])(
  'each query takes its own nearest container: %j %j',
  (far, near, on, off) => {
    const [outer, inner, element] = [
      { containerType: 'inline-size', ...far },
      near,
      { color: { _: 'red', [on]: 'green', [off]: 'red' } },
    ].map((styles) => {
      const node = document.createElement('div');
      node.className = computeStyles(styles as Styles).className;
      return node;
    });
    outer.append(inner);
    inner.append(element);
    document.body.append(outer);

    expect(getComputedStyle(element).color).toBe(GREEN);
  },
);

it.each([
  // [the state of the element, the map, the color]
  [
    'hovered',
    { _: 'red', '@(card, w < 40x)': 'green', hovered: 'green' },
    GREEN,
  ],
  ['hovered', { _: 'red', '@(card, w < 40x) | hovered': 'green' }, GREEN],
  ['', { _: 'green', 'hovered & @(card, w < 40x)': 'red' }, GREEN],
  // The page is a container, and there is no card.
  ['', { _: 'red', '@(card, w < 40x) | @(page, w > 1px)': 'green' }, GREEN],
  [
    'hovered',
    { hovered: 'green', active: 'red', 'hovered & @(card, w < 40x)': 'green' },
    GREEN,
  ],
  ['', { _: 'green', hovered: 'red', '@(card, w < 40x)': 'green' }, GREEN],
  [
    'hovered',
    { _: 'red', 'hovered & !@(card, w < 40x)': 'green' },
    'rgb(0, 0, 0)',
  ],
])(
  'only the states that need the container do nothing without it: "%s" %j',
  (state, color, expected) => {
    const page = document.createElement('div');
    page.style.container = 'page / inline-size';
    const element = document.createElement('div');
    element.className = computeStyles({ color } as Styles).className;
    if (state) element.setAttribute(`data-${state}`, '');
    page.append(element);
    document.body.append(page);

    expect(getComputedStyle(element).color).toBe(expected);
  },
);

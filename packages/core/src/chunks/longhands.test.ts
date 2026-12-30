/**
 * Two styles that set the same CSS property, such as a shorthand and its
 * longhand, on one element.
 *
 * Two classes have the same specificity, so the one whose rules came to the
 * page last wins. Such styles therefore have to be in one chunk. In a chunk, a
 * longhand wins over its shorthand, and a plain CSS property over a style of
 * Tasty that writes it. The pairs are asked from the browser, so a property that
 * is new there fails here until it has its place.
 */
import { computeStylesWith } from '../compute-styles';
import { renderStyles } from '../pipeline';
import { ServerStyleCollector } from '../ssr/collector';
import { predefine } from '../styles/predefined';
import type { Styles } from '../styles/types';
import { getWeakerNames } from '../styles/weaker-names';
import { createRandom } from '../test/state-oracle';
import { dropVendorPrefix } from '../utils/string';

import { categorizeStyleKeys } from './definitions';

const toCamel = (property: string) =>
  property.startsWith('-')
    ? property
    : property.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());

const toKebab = (style: string) =>
  style.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

// ============================================================================
// What each CSS property sets, from the browser
// ============================================================================

const probe = document.createElement('div');
document.body.append(probe);

/** What the shorthands of Firefox and Safari set too. */
const MORE_LONGHANDS: Record<string, string[]> = {
  animation: ['animation-composition'],
  background: ['background-repeat-x', 'background-repeat-y'],
  'background-repeat': ['background-repeat-x', 'background-repeat-y'],
  border: ['-webkit-border-image'],
  mask: ['source', 'slice', 'width', 'outset', 'repeat', 'mode'].flatMap(
    (part) => [`mask-border-${part}`, `-webkit-mask-box-image-${part}`],
  ),
  'text-decoration': ['text-decoration-inset'],
  'white-space': ['white-space-trim'],
  size: ['width', 'height'],
  'min-size': ['min-width', 'min-height'],
  'max-size': ['max-width', 'max-height'],
};
MORE_LONGHANDS['-webkit-mask'] = MORE_LONGHANDS.mask;
MORE_LONGHANDS['mask-border'] = MORE_LONGHANDS.mask;

/** Every property of the browser with the longhands that it sets. */
function readLonghands(): Map<string, string[]> {
  const longhands = new Map<string, string[]>();
  const names = new Set<string>(getComputedStyle(probe));

  for (const name in document.body.style) {
    names.add(toKebab(name).replace(/^(webkit|moz|ms)-/, '-$1-'));
  }

  for (const name of names) {
    probe.style.cssText = `${name}: inherit`;
    if (probe.style.length) longhands.set(name, [...probe.style]);
  }

  for (const [name, more] of Object.entries(MORE_LONGHANDS)) {
    const known = longhands.get(name) ?? [];
    longhands.set(name, [...new Set([...known, ...more])]);
    for (const long of more) {
      if (!longhands.has(long)) longhands.set(long, [long]);
    }
  }

  return longhands;
}

const LONGHANDS = readLonghands();

const MODES = ['horizontal-tb', 'vertical-rl', 'vertical-lr'].flatMap((mode) =>
  ['ltr', 'rtl'].map(
    (direction) => `writing-mode: ${mode}; direction: ${direction};`,
  ),
);

/**
 * Per mode, the physical longhand that a logical one sets: `margin-left` for
 * `margin-inline-start`.
 */
function readPhysical(): Map<string, string>[] {
  const all = [...new Set([...LONGHANDS.values()].flat())];
  const isLogical = (name: string) =>
    /(^|-)(block|inline|start|end)(-|$)/.test(name);
  const logical = all.filter(isLogical);
  const others = all.filter((name) => !isLogical(name));
  const computed = getComputedStyle(probe);
  const read = () => others.map((name) => computed.getPropertyValue(name));

  return MODES.map((mode) => {
    // Without a box, sizes and edges have the value that is set.
    const base = `display: none; border: 1px solid; ${mode}`;
    const physical = new Map<string, string>();
    probe.style.cssText = base;
    const before = read();

    for (const name of logical) {
      for (const value of ['7px', 'red', 'dashed', 'clip', 'none', 'bevel']) {
        if (!CSS.supports(name, value)) continue;

        probe.style.cssText = `${base} ${name}: ${value}`;
        const own = computed.getPropertyValue(name);
        const index = read().findIndex(
          (now, i) => now !== before[i] && now === own,
        );
        if (index >= 0) physical.set(name, others[index]);
      }
    }

    return physical;
  });
}

const PHYSICAL = readPhysical();

// ============================================================================
// What each style sets
// ============================================================================

/** Values for the styles with a syntax of their own. */
const SAMPLES: Record<string, Styles[]> = {
  display: [{ display: 'grid' }],
  hide: [{ hide: true }],
  textOverflow: [{ textOverflow: 'ellipsis / 3' }],
  whiteSpace: [{ whiteSpace: 'nowrap' }],
  scrollbar: [{ scrollbar: 'thin always both-edges' }],
  flow: [
    { flow: 'row wrap', display: 'flex' },
    { flow: 'row dense', display: 'grid' },
  ],
  gap: [{ gap: '1px 2px', display: 'flex' }],
  fill: [{ fill: 'red' }],
  svgFill: [{ svgFill: 'red' }],
  backgroundColor: [{ backgroundColor: 'red' }],
  image: [{ image: 'url(a.png)' }],
  color: [{ color: 'red' }],
  transition: [{ transition: 'fill 1s' }],
  radius: [{ radius: '1px' }, { radius: '1px inherit' }],
  shadow: [{ shadow: true }],
  fade: [{ fade: '1px' }],
  preset: [{ preset: 't3 / strong italic' }],
  width: [{ width: '1px 2px 3px' }],
  height: [{ height: '1px 2px 3px' }],
  blockSize: [{ blockSize: '1px 2px 3px' }],
  inlineSize: [{ inlineSize: '1px 2px 3px' }],
  place: [{ place: 'center' }],
  align: [{ align: 'center' }],
  justify: [{ justify: 'center' }],
  gridAreas: [{ gridAreas: '"a"' }],
};

/** The styles that write their longhands when one side is a CSS-wide keyword. */
const WITH_LONGHAND = [
  ...['padding', 'margin', 'inset', 'scrollMargin', 'scrollPadding'],
  ...['Padding', 'Margin', 'Inset', 'ScrollMargin', 'ScrollPadding'].flatMap(
    (part) => [`block${part}`, `inline${part}`],
  ),
];

for (const name of WITH_LONGHAND) {
  SAMPLES[name] = [{ [name]: '1px' }, { [name]: '1px inherit' }];
}
SAMPLES.border = [{ border: '1px' }, { border: '1px, inherit top' }];
for (const name of ['blockBorder', 'inlineBorder']) {
  SAMPLES[name] = [{ [name]: '1px' }, { [name]: '1px, inherit start' }];
}

const HANDLERS = new Set(Object.values(predefine()).flat());

/** The properties that a style sets on the element itself. */
function propertiesOf(name: string): Set<string> {
  const properties = new Set<string>();

  for (const styles of SAMPLES[name] ?? [{ [name]: '1px' }]) {
    // Not the properties of `display`, which `flow` and `gap` only read.
    const { display: _display, ...rest } = styles;
    const others = Object.keys(name in rest ? rest : styles);

    for (const handler of HANDLERS) {
      if (!handler.handles.some((style) => others.includes(style))) continue;

      for (const result of [handler(styles as never) ?? []].flat()) {
        if ((result as { $?: string }).$) continue;
        for (const property in result) properties.add(property);
      }
    }
  }

  if (!properties.size) {
    for (const rule of renderStyles({ [name]: 'inherit' }, '.t')) {
      properties.add(rule.declarations.split(':')[0].trim());
    }
  }

  return properties;
}

interface Style {
  name: string;
  /** Per mode, the longhands it sets, by their physical names. */
  sets: Set<string>[];
}

const STYLES: Style[] = [
  ...new Set([
    ...[...LONGHANDS.keys()].map(toCamel),
    ...[...HANDLERS].flatMap((handler) => [...handler.handles]),
  ]),
].map((name) => {
  const longhands = [...propertiesOf(name)].flatMap((property) =>
    property.startsWith('--') ? [] : (LONGHANDS.get(property) ?? [property]),
  );

  return {
    name,
    sets: PHYSICAL.map(
      (physical) =>
        new Set(longhands.map((long) => physical.get(long) ?? long)),
    ),
  };
});

/** Both set the same thing in some mode. */
const PAIRS: [Style, Style][] = STYLES.flatMap((one, index) =>
  STYLES.slice(index + 1)
    .filter((two) =>
      one.sets.some((sets, mode) =>
        [...sets].some((x) => two.sets[mode].has(x)),
      ),
    )
    .map((two): [Style, Style] => [one, two]),
);

// ============================================================================
// What applies
// ============================================================================

/** In what the element is: its modifiers, and whether it appears just now. */
interface State {
  mods?: string[];
  starting?: boolean;
}

/**
 * What the CSS of `styles` sets on an element, by physical longhand. Its rules
 * have the same specificity, so their order decides.
 */
function applied(
  styles: Styles,
  mode = 0,
  { mods = [], starting = false }: State = {},
): Map<string, string> {
  probe.className = 't';
  for (const mod of ['alpha', 'beta']) {
    probe.toggleAttribute(`data-${mod}`, mods.includes(mod));
  }

  probe.style.cssText = renderStyles(styles, '.t')
    .filter((rule) => starting || !rule.startingStyle)
    .filter((rule) => probe.matches(rule.selector))
    .map((rule) => rule.declarations)
    .join('');

  return new Map(
    [...probe.style].map((long) => [
      PHYSICAL[mode].get(long) ?? long,
      probe.style.getPropertyValue(long),
    ]),
  );
}

const CANDIDATES =
  '1px,2px,1,2,red,blue,solid,dashed,1px solid,2px dashed,auto,hidden,visible,none,scroll,clip,start,end,center,left,right,row,column,wrap,nowrap,1s,2s,ease,linear,url(a),url(b),round,bevel,"a","b",normal,both,block,inline,all,contain,cover,x,y,no-repeat,repeat-x,strict,pre,pre-line,always,avoid,text,alternate,reverse,running,paused,infinite,thin,over,under,filled,open,balance,pretty,1/2,2/3,100,400,italic,bold,small-caps,grid,flex,evenodd,stable,xor,add,luminance,alpha,true,ellipsis,break-word,anywhere,drag,no-drag,fixed,local,border-box,padding-box,content-box,"liga",jis78,ruby,tabular-nums,oldstyle-nums,sub,super,styleset(a),inside,outside,exclude,intersect,most-width,economy,exact,--a,--b,red blue,blue red,trim-start,trim-end,underline,overline,uppercase,lowercase,rotate(1deg),rotate(2deg),flat,preserve-3d,allow-discrete,collapse,preserve,vertical,horizontal,inline-size,1px 1px red,2px 2px blue,repeat,space,source-over,replace'.split(
    ',',
  );

/** `flow` and `gap` need a layout. */
const contextOf = (...names: string[]): Styles =>
  names.some((name) => name === 'flow' || name === 'gap')
    ? { display: 'flex' }
    : {};

/** Two values of a style that the browser takes, and that differ. */
function readValues({ name, sets }: Style): string[] {
  const values = new Map<string, string>();

  for (const value of CANDIDATES) {
    const result = applied({ ...contextOf(name), [name]: value });
    const css = JSON.stringify([...result]);
    if (values.has(css) || ![...sets[0]].some((x) => result.has(x))) continue;

    values.set(css, value);
    if (values.size === 2) break;
  }

  return [...values.values()];
}

const VALUES = new Map(STYLES.map((style) => [style.name, readValues(style)]));

/** The pairs that the browser takes two values of each for. */
const VALUED = PAIRS.filter((pair) =>
  pair.every(({ name }) => VALUES.get(name)!.length === 2),
);

/** Names of one handler, which decides itself what wins. */
const isOneHandler = (...names: string[]) =>
  [...HANDLERS].some(({ handles }) => names.every((x) => handles.includes(x)));

/** Whether a style wins over another one. A vendor prefix doesn't count. */
const isStronger = (name: string, other: string) =>
  getWeakerNames(name).includes(dropVendorPrefix(other));

/** The other pairs with a winner, and a writing mode where they meet. */
const RANKED = VALUED.flatMap((pair) =>
  [pair, [...pair].reverse()]
    .filter(([outer, inner]) => isStronger(inner.name, outer.name))
    .filter(([outer, inner]) => !isOneHandler(outer.name, inner.name))
    .map(([outer, inner]) => ({
      outer: outer.name,
      inner: inner.name,
      mode: outer.sets.findIndex((sets, mode) =>
        [...sets].some((long) => inner.sets[mode].has(long)),
      ),
      context: contextOf(outer.name, inner.name),
    })),
);

type StateMap = Record<string, string>;

/** The value of a map in a state: the last of its keys that holds. */
function resolve(map: StateMap, { mods = [], starting }: State) {
  return Object.entries(map).findLast(
    ([key]) =>
      key.startsWith('_') ||
      (key === '@starting' ? starting : mods.includes(key)),
  )?.[1];
}

const STATES: State[] = [
  {},
  { mods: ['alpha'] },
  { mods: ['beta'] },
  { mods: ['alpha', 'beta'] },
  { starting: true },
  { starting: true, mods: ['alpha'] },
];

/** State maps for a shorthand and its longhand, from two values of each. */
const MAPS: ((
  outer: string[],
  inner: string[],
) => [outer: StateMap, inner: StateMap])[] = [
  ([a, b], [x]) => [{ _: a, alpha: b }, { _: x }],
  ([a], [x, y]) => [{ _: a }, { _: x, alpha: y }],
  ([a, b], [x, y]) => [
    { _: a, beta: b, alpha: a },
    { _: x, alpha: y },
  ],
  ([a, b], [x, y]) => [
    { _: a, '@starting': b },
    { _: x, alpha: y },
  ],
  ([a, b], [x, y]) => [
    { _: a, '@starting': b },
    { _: x, '@starting': y },
  ],
  ([a, b], [x]) => [{ __: a, alpha: b }, { _: x }],
  ([a, b], [x, y]) => [
    { _: a, alpha: b },
    { __: x, beta: y },
  ],
  ([a, b], [x, y]) => [
    { __: a, alpha: b },
    { __: x, beta: y },
  ],
];

// ============================================================================
// Tests
// ============================================================================

/**
 * Render components on one page, in this order, and return what each one and
 * its `Part` have, with and without a modifier.
 */
function renderPage(
  components: Styles[],
  mode: number,
  longhands: Iterable<string>,
): string[] {
  const collector = new ServerStyleCollector();
  const classNames = components.map(
    (styles) =>
      computeStylesWith(styles, undefined, { getCollector: () => collector })
        .className,
  );
  const sheet = document.createElement('style');
  sheet.textContent = collector.getCSS();
  document.head.append(sheet);

  probe.style.cssText = MODES[mode];
  const part = document.createElement('div');
  part.dataset.element = 'Part';
  probe.append(part);

  const results = classNames.map((className) => {
    probe.className = className;

    return [true, false]
      .flatMap((alpha) => {
        probe.toggleAttribute('data-alpha', alpha);
        return [probe, part].flatMap((element) =>
          [...longhands].map(
            (long) =>
              `${long}: ${getComputedStyle(element).getPropertyValue(long)}`,
          ),
        );
      })
      .join('; ');
  });
  sheet.remove();
  part.remove();

  return results;
}

/** Each component has on a page with others what it has alone, in any order. */
function isStable(
  components: Styles[],
  mode: number,
  longhands: Iterable<string>,
): boolean {
  const alone = components.map(
    (styles) => renderPage([styles], mode, longhands)[0],
  );
  const page = renderPage(components, mode, longhands);
  const reversed = renderPage([...components].reverse(), mode, longhands);

  return alone.every(
    (result, i) => result === page[i] && result === reversed.at(-1 - i),
  );
}

describe('two styles that set the same property', () => {
  it('are in one chunk', () => {
    const split = PAIRS.map(([one, two]) => ({
      names: `${one.name}, ${two.name}`,
      chunks: categorizeStyleKeys({ [one.name]: '1', [two.name]: '1' }),
    })).filter(({ chunks }) => chunks.size > 1);

    // A new pair needs one of its names in a list of `style-chunk-map.ts`.
    expect(split.map(({ names }) => names)).toEqual([]);
    expect(PAIRS.length).toBeGreaterThan(1500);
  });

  it('have values for the next tests', () => {
    const names = PAIRS.flat()
      .map(({ name }) => name)
      .filter((name) => VALUES.get(name)!.length < 2)
      .filter((name) => CSS.supports(toKebab(name), 'inherit'));

    // For a new property, add two of its values to `CANDIDATES`.
    expect([...new Set(names)]).toEqual([]);
  });

  it('have a winner when only one of them is logical, among those of Tasty', () => {
    const isLogical = (name: string) =>
      /^(block|inline)|(Block|Inline)Size/.test(name);
    const pairs = PAIRS.map((pair) => pair.map(({ name }) => name))
      .filter((names) =>
        names.every((name) =>
          [...HANDLERS].some(({ handles }) => handles.includes(name)),
        ),
      )
      .filter(([one, two]) => isLogical(one) !== isLogical(two))
      .map(([one, two]) => (isLogical(one) ? [two, one] : [one, two]))
      // An app that gives a component a `width` doesn't know that the component
      // has an `inlineSize`.
      .map(([physical, logical]) =>
        /^(min|max)?(width|height)$/i.test(physical)
          ? [logical, physical]
          : [physical, logical],
      );

    expect(pairs.filter(([outer, inner]) => !isStronger(inner, outer))).toEqual(
      [],
    );
    expect(pairs.length).toBeGreaterThan(80);
  });

  it('have a winner when both are styles of Tasty', () => {
    const isTasty = (name: string) =>
      [...HANDLERS].some(({ handles }) => handles.includes(name));

    const open = PAIRS.map((pair) => pair.map(({ name }) => name)).filter(
      ([one, two]) =>
        isTasty(one) &&
        isTasty(two) &&
        !isOneHandler(one, two) &&
        // `fill` and `image` give way to the plain CSS properties.
        !['fill', 'image'].some((name) => name === one || name === two) &&
        !isStronger(one, two) &&
        !isStronger(two, one),
    );

    expect(open).toEqual([]);
  });

  it('have a winner when only one of them is plain CSS', () => {
    // `fill` and `image` give way to them, so they need no order.
    const isPlain = ({ name }: Style) =>
      name.startsWith('background') ||
      ![...HANDLERS].some(({ handles }) => handles.includes(name));
    // An old name of a property that has a style, unless the style writes it.
    const isOther = ({ name }: Style, other: Style) =>
      name.startsWith('-webkit-') && !propertiesOf(other.name).has(name);

    const open = PAIRS.filter(
      ([one, two]) =>
        isPlain(one) !== isPlain(two) &&
        !isOther(one, two) &&
        !isOther(two, one),
    )
      .map((pair) => pair.map(({ name }) => name))
      .filter(
        ([one, two]) =>
          !['fill', 'image'].some((name) => name === one || name === two) &&
          !isStronger(one, two) &&
          !isStronger(two, one),
      );

    // A new pair needs a line in `styles/weaker-names.ts`.
    expect(open).toEqual([]);
  });

  it('have a winner when one is a part of the other one', () => {
    const longhandsOf = (name: string) => LONGHANDS.get(toKebab(name)) ?? [];
    // `-webkit-border-before`, which has other words now: `borderBlockStart`.
    const isOldName = (name: string) =>
      name.startsWith('-webkit-') &&
      !LONGHANDS.has(toKebab(dropVendorPrefix(name)));

    const parts = PAIRS.flatMap((pair) => [pair, [...pair].reverse()])
      .map((pair) => pair.map(({ name }) => name))
      .filter(([outer, inner]) => {
        const all = longhandsOf(outer);
        const own = longhandsOf(inner);
        return (
          isOldName(outer) === isOldName(inner) &&
          // `placeItems` reads `alignItems`, so `-webkit-align-items` is old too.
          !isOneHandler(dropVendorPrefix(outer), dropVendorPrefix(inner)) &&
          own.length > 0 &&
          own.length < all.length &&
          own.every((long) => all.includes(long))
        );
      });

    // A new pair needs a line in `styles/weaker-names.ts`.
    expect(parts.filter(([outer, inner]) => !isStronger(inner, outer))).toEqual(
      [],
    );
    expect(parts.length).toBeGreaterThan(500);
  });

  it('let the stronger one win, in every state', () => {
    const wrong = new Set<string>();

    for (const { outer, inner, mode, context } of RANKED) {
      for (const toMaps of MAPS) {
        const [one, two] = toMaps(VALUES.get(outer)!, VALUES.get(inner)!);
        // Its rules are first, and rules with the same selector merge there.
        const first = { ...context, zIndex: { _: '1', alpha: '2' } };

        for (const styles of [
          { ...first, [outer]: one, [inner]: two },
          { ...first, [inner]: two, [outer]: one },
        ]) {
          for (const state of STATES) {
            const actual = applied(styles, mode, state);
            const expected = [
              ...applied({ ...context, [outer]: resolve(one, state) }, mode),
              ...applied({ ...context, [inner]: resolve(two, state) }, mode),
            ];

            for (const [long, value] of new Map(expected)) {
              if (actual.get(long) !== value) {
                wrong.add(JSON.stringify({ outer, inner, one, two, state }));
              }
            }
          }
        }
      }
    }

    expect([...wrong]).toEqual([]);
    expect(RANKED.length).toBeGreaterThan(300);
  }, 60_000);

  it('give a component the same result on every page', () => {
    const random = createRandom(601);
    const wrong: string[] = [];

    for (let i = 0; i < 400; i++) {
      const [one, two] = VALUED[Math.floor(random() * VALUED.length)];
      const mode = Math.floor(random() * MODES.length);
      const longhands = new Set([...one.sets[mode], ...two.sets[mode]]);
      const [a, b] = VALUES.get(one.name)!;
      const [x, y] = VALUES.get(two.name)!;
      const context = contextOf(one.name, two.name);
      const components: Styles[] = [
        { ...context, [one.name]: a, [two.name]: x },
        { ...context, [one.name]: b, [two.name]: x },
        { ...context, [one.name]: a, [two.name]: y },
        { ...context, [one.name]: { _: a, alpha: b }, [two.name]: y },
        // In a sub-element, the order of the names can decide.
        { Part: { ...context, [one.name]: a, [two.name]: x } },
        { Part: { ...context, [two.name]: x, [one.name]: a } },
      ];

      if (!isStable(components, mode, longhands)) {
        wrong.push(`${one.name}, ${two.name}`);
      }
    }

    expect(wrong).toEqual([]);
  }, 60_000);

  it('give a line the same thickness on every page', () => {
    const link = {
      textDecoration: 'underline',
      textDecorationThickness: '2px',
    };
    const other = { ...link, textDecoration: 'line-through' };
    const longhands = LONGHANDS.get('text-decoration')!;

    expect(renderPage([other], 0, longhands)[0]).toContain(
      'text-decoration-thickness: 2px',
    );
    expect(isStable([link, other], 0, longhands)).toBe(true);
  });

  it('keep their order in two selectors that match one element', () => {
    const sheet = document.createElement('style');
    document.head.append(sheet);
    probe.style.cssText = '';

    for (const [shorthand, longhand] of [
      [{ border: '1px solid' }, 'borderColor'],
      [{ textDecoration: 'underline' }, 'textDecorationColor'],
    ] as const) {
      const styles = {
        A: { $: '.a', ...shorthand, [longhand]: 'red' },
        B: { $: '.b', [longhand]: 'blue' },
      };
      sheet.textContent = renderStyles(styles, 'body')
        .map((rule) => `${rule.selector} { ${rule.declarations} }`)
        .join('\n');
      probe.className = 'a b';

      // Both set the longhand, and the later one wins, as in CSS.
      expect(getComputedStyle(probe).getPropertyValue(toKebab(longhand))).toBe(
        'rgb(0, 0, 255)',
      );
    }

    sheet.remove();
  });
});

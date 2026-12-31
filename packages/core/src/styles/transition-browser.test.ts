import { createRandom } from '../test/state-oracle';

import { predefine } from './predefined';
import {
  transitionName,
  transitionProperties,
  transitionStyle,
} from './transition';

describe('a transition of a style', () => {
  const names = Object.keys(predefine());

  it.each([...names, 'theme', 'text'])(
    'names only properties that the browser knows: %s',
    (name) => {
      const unknown = transitionProperties(transitionName(name)).filter(
        (property) => !CSS.supports(property, 'inherit'),
      );
      expect(unknown).toEqual([]);
    },
  );
});

/**
 * An entry that names one property wins over a group, in either order. For the
 * rest, and for `all`, the later entry wins. The browser runs each list, and
 * says which properties a shorthand sets.
 */
describe('the times of a list', () => {
  const NAMES = [
    ...['all', 'theme', 'color', 'fill', 'opacity', 'shadow'],
    ...['border', 'borderTop', 'borderColor', 'borderTopColor'],
    ...['border-block-start', 'inlineBorder', 'borderSpacing'],
    ...['radius', 'borderTopLeftRadius', 'outline', 'outlineColor'],
    ...['outlineOffset', 'gap', 'rowGap', 'margin', 'marginTop'],
    ...['marginInline', 'preset', 'font', 'fontSize', 'letterSpacing'],
    ...['lineHeight', 'flow', 'flex', 'flexFlow', 'flexDirection'],
    ...['align', 'alignItems', 'justify', 'place', 'placeItems'],
    ...['width', 'min-width', 'inlineSize', 'min-inline-size'],
    ...['-webkit-box-shadow', 'fade', '-webkit-mask-image', 'inset', 'top'],
  ];
  /** Every property that the names set, with a value that can change. */
  const stylesAt = (n: number) => {
    const color = `rgb(${n} ${n} ${n})`;
    return `
      color: ${color}; background-color: ${color}; opacity: 0.${n};
      background-image: linear-gradient(${color}, red);
      border: ${n}px solid ${color}; border-radius: ${n}px;
      border-spacing: ${n}px; box-shadow: 0 0 ${n}px ${color};
      outline: ${n}px solid ${color}; outline-offset: ${n}px;
      gap: ${n}px; margin: ${n}px;
      font: ${n}00 ${n}px / ${n} serif; letter-spacing: ${n}px;
      flex: ${n}; flex-flow: ${n === 1 ? 'row nowrap' : 'column wrap'};
      place-items: ${n === 1 ? 'start' : 'end'};
      place-content: ${n === 1 ? 'start' : 'end'};
      width: ${n}px; min-width: ${n}px; max-width: ${n}px;
      mask: linear-gradient(${color}, red); inset: ${n}px;`;
  };
  const element = document.createElement('div');
  document.body.append(element);

  /** The longhands that change with a transition, each with its duration. */
  function run(transition: string): Map<string, number> {
    element.style.cssText = stylesAt(1);
    element.getBoundingClientRect();
    // Words, such as those of `flex-flow`, change only with `allow-discrete`.
    element.style.cssText = `${stylesAt(9)}
      transition: ${transition}; transition-behavior: allow-discrete`;

    return new Map(
      element.getAnimations().map((animation) => {
        const { duration } = animation.effect!.getComputedTiming();
        animation.cancel();
        return [
          (animation as CSSTransition).transitionProperty,
          Number(duration) / 1000,
        ];
      }),
    );
  }

  const longhands = [...run('all 1s').keys()];
  /** What each property of a name sets, as the browser runs it. */
  const entries = new Map(
    NAMES.map((name) => [
      name,
      transitionProperties(transitionName(name)).map(
        (property) => new Set(run(`${property} 1s`).keys()),
      ),
    ]),
  );

  /** What the rule says about a list whose first entry takes 1 second. */
  function expected(names: string[]): Map<string, number> {
    const times = new Map<string, number>();

    for (const longhand of longhands) {
      let hasNamed = false;
      names.forEach((name, i) => {
        const entry = entries.get(name)!;
        const isNamed = entry.length === 1 && name !== 'all';
        if (
          entry.some((property) => property.has(longhand)) &&
          (isNamed || name === 'all' || !hasNamed)
        ) {
          hasNamed = isNamed;
          times.set(longhand, i + 1);
        }
      });
    }
    return times;
  }

  /** The lists whose times are not the ones of the rule. */
  function findWrong(lists: string[][]): string[] {
    return lists.flatMap((names) => {
      const list = names.map((name, i) => `${name} ${i + 1}s`).join(', ');
      const css = transitionStyle({ transition: list }) as {
        transition: string;
      };
      const times = run(css.transition);
      const wrong = [...expected(names)].filter(
        ([longhand, time]) => times.get(longhand) !== time,
      );
      return wrong.length ? [`${list}: ${wrong.join(' ')}`] : [];
    });
  }

  it('follow the rule for each pair of names', () => {
    expect(longhands.length).toBeGreaterThan(30);
    expect(
      findWrong(NAMES.flatMap((first) => NAMES.map((name) => [first, name]))),
    ).toEqual([]);
  });

  it('follow the rule for longer lists', () => {
    const random = createRandom(613);
    const pick = () => NAMES[Math.floor(random() * NAMES.length)];
    const lists = Array.from({ length: 600 }, (_, i) =>
      Array.from({ length: 3 + (i % 3) }, pick),
    );
    lists.push(['alignItems', 'placeItems', 'place']);
    lists.push(['lineHeight', 'font', 'preset']);
    expect(findWrong(lists)).toEqual([]);
  });
});

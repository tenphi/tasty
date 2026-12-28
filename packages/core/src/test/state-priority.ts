/**
 * State-map priority, checked against a real cascade.
 *
 * The one guarantee every pipeline stage has to keep is that a state map
 * resolves by authored order: in any state, the last key whose condition
 * holds wins, and the default state `_` applies only when no other key does.
 * The stages that simplify a map on the way to CSS (don't-care extraction,
 * same-value merging, exclusive negation, OR expansion, rule merging) are
 * each allowed to rewrite it only in ways that keep that true.
 *
 * Asserting on CSS text cannot tell whether they did: a wrong rewrite is
 * still well-formed CSS, and a snapshot of it passes. So these tests render
 * each map, put the CSS in the page, and read back what the browser actually
 * applies — in every combination of the states the map can see — comparing
 * it with `resolveStateMap`, a direct statement of the priority rule in
 * `src/test/state-oracle.ts`.
 *
 * The value is carried by `order`, which applies to any element and computes
 * to the integer it was given (`0` when nothing sets it).
 *
 * The suites are split by kind (`src/pipeline/state-priority*.test.ts`), so
 * that Vitest runs them in parallel. This module holds what they share.
 */
import { computeStyles, computeStylesWith } from '../compute-styles';
import { destroy } from '../injector';
import { clearPipelineCache, renderStyles } from '../pipeline';
import { setWarningHandler } from '../pipeline/warnings';
import { ServerStyleCollector } from '../ssr/collector';
import { formatRules } from '../ssr/format-rules';
import type { Styles } from '../styles/types';

import type { OracleMap, OracleState, OracleValue } from './state-oracle';
import {
  ORACLE_MODS,
  allOracleStates,
  createRandom,
  describeState,
  randomStateMap,
  resolveStateMap,
} from './state-oracle';

type RenderPath = 'pipeline' | 'runtime' | 'ssr';

interface CheckOptions {
  /** How the CSS is produced and the class allocated. */
  path: RenderPath;
  /**
   * Style a `Title` sub-element with the map instead of the root. Keys then
   * still read the root's states, and `@own(epsilon)` reads the sub-element's.
   */
  subElement?: boolean;
}

interface Target {
  map: OracleMap;
  parent: HTMLElement;
  /** The element that carries the class and the states. */
  root: HTMLElement;
  /** A child of `root`, for `:has(> [data-inner])`. */
  inner: HTMLElement;
  /** The element the map styles: `root`, or its `Title` sub-element. */
  styled: HTMLElement;
  css: string;
}

interface OrderRule {
  selector: string;
  value: string;
  /** Whether every `@media` / `@supports` around the rule holds here. */
  active: boolean;
  /** Whether the value is in `@starting-style`. */
  starting: boolean;
}

/** How many failing states to report per map. */
const REPORTED_STATES = 6;

function stylesFor(map: OracleMap, subElement = false): Styles {
  const styles = { order: map };
  return (subElement ? { Title: styles } : styles) as unknown as Styles;
}

/** Every style rule in the document that sets `order`. */
function collectOrderRules(): OrderRule[] {
  const rules: OrderRule[] = [];

  const walk = (list: CSSRuleList, active: boolean) => {
    for (const rule of Array.from(list)) {
      if (rule instanceof CSSMediaRule) {
        walk(rule.cssRules, active && matchMedia(rule.media.mediaText).matches);
      } else if (rule instanceof CSSSupportsRule) {
        walk(rule.cssRules, active && CSS.supports(rule.conditionText));
      } else if (rule instanceof CSSStyleRule) {
        const add = (style: CSSStyleDeclaration, starting: boolean) => {
          const value = style.getPropertyValue('order');
          if (value) {
            rules.push({
              selector: rule.selectorText,
              value,
              active,
              starting,
            });
          }
        };
        add(rule.style, false);
        // `.t { @starting-style { order: 1 } }`
        for (const nested of Array.from(rule.cssRules)) {
          const { cssRules } = nested as CSSGroupingRule;
          for (const { style } of Array.from(cssRules) as CSSStyleRule[]) {
            add(style, true);
          }
        }
      }
    }
  };

  for (const sheet of Array.from(document.styleSheets)) {
    walk(sheet.cssRules, true);
  }

  return rules;
}

function mountTarget(map: OracleMap, subElement: boolean): Target {
  const parent = document.createElement('div');
  const root = document.createElement('div');
  const inner = document.createElement('span');
  root.append(inner);
  parent.append(root);

  let styled = root;
  if (subElement) {
    styled = document.createElement('div');
    styled.setAttribute('data-element', 'Title');
    root.append(styled);
  }

  return { map, parent, root, inner, styled, css: '' };
}

/** Put `state` on the document and on every target. */
function applyState(
  targets: Pick<Target, 'parent' | 'root' | 'inner' | 'styled'>[],
  state: OracleState,
  subElement = false,
): void {
  document.documentElement.toggleAttribute('data-night', state.night);

  for (const { parent, root, inner, styled } of targets) {
    parent.toggleAttribute('data-open', state.open);
    for (const mod of ORACLE_MODS) {
      root.toggleAttribute(`data-${mod}`, state.mods.has(mod));
    }
    if (state.theme === null) root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', state.theme);
    inner.toggleAttribute('data-inner', state.inner);
    if (subElement) styled.toggleAttribute('data-epsilon', state.own);
  }
}

const isStarting = (key: string) => key.includes('@starting');

/**
 * Render every map, apply each state to all of them at once, and return one
 * message per map that misbehaves anywhere. All maps are mounted together, as
 * components on one page would be.
 *
 * Two things are checked in every state:
 *
 * - the computed `order` is the value the oracle resolves;
 * - rules are mutually exclusive: at most one distinct value applies (plus
 *   the `__` floor, which is layered underneath by design). Two overlapping
 *   rules can still compute the right value, because the cascade sort puts
 *   the higher-priority one last, but the pipeline promises not to rely on
 *   that — so an overlap is a failure even when the value is right.
 */
export function checkPriority(
  maps: OracleMap[],
  { path, subElement = false }: CheckOptions,
): string[] {
  const container = document.createElement('div');
  const sheet = document.createElement('style');
  const collector = path === 'ssr' ? new ServerStyleCollector() : null;

  const targets = maps.map((map, index) => {
    const target = mountTarget(map, subElement);
    container.append(target.parent);

    const styles = stylesFor(map, subElement);
    if (path === 'pipeline') {
      const className = `sp${index}`;
      target.css = formatRules(renderStyles(styles).rules, className);
      target.root.className = className;
    } else {
      target.root.className = computeStylesWith(styles, undefined, {
        getCollector: () => collector,
      }).className;
    }

    return target;
  });

  sheet.textContent = collector
    ? collector.getCSS()
    : targets.map((t) => t.css).join('\n');
  document.head.append(sheet);
  document.body.append(container);

  const mismatches = targets.map(() => [] as string[]);
  const activeRules = collectOrderRules().filter((rule) => rule.active);
  // Only a rule naming one of the root's classes can match what it styles.
  const rulesOf = targets.map(({ root }) => {
    const classes = [...root.classList].map(
      (name) => new RegExp(`\\.${name}(?![\\w-])`),
    );
    return activeRules.filter((rule) =>
      classes.some((pattern) => pattern.test(rule.selector)),
    );
  });

  try {
    for (const state of allOracleStates(subElement)) {
      applyState(targets, state, subElement);

      targets.forEach((target, index) => {
        if (mismatches[index].length >= REPORTED_STATES) return;

        const expected = resolveStateMap(target.map, state) ?? '0';
        const actual = getComputedStyle(target.styled).order;

        if (actual !== expected) {
          mismatches[index].push(
            `    ${describeState(state)}: expected ${expected}, got ${actual}`,
          );
          return;
        }

        const matching = rulesOf[index].filter((rule) =>
          target.styled.matches(rule.selector),
        );
        const floor = target.map.__ ?? undefined;

        for (const starting of [false, true]) {
          const values = matching
            .filter((rule) => rule.starting === starting)
            .map((rule) => rule.value);
          const at = describeState({ ...state, starting });

          // No element shows its starting style, so the rules have to do. Where
          // no key with a value holds, there is none, and the element starts
          // with the style that it has. A floor is no starting style.
          if (starting && Object.keys(target.map).some(isStarting)) {
            const start =
              resolveStateMap(
                { ...target.map, __: null },
                { ...state, starting },
              ) ?? expected;
            const started = values.at(-1) ?? expected;
            if (started !== start) {
              mismatches[index].push(
                `    ${at}: expected ${start}, got ${started}`,
              );
            }
          }

          const applied = new Set(values.filter((value) => value !== floor));
          if (applied.size > 1) {
            mismatches[index].push(
              `    ${at}: overlapping rules set ${[...applied].join(' and ')}`,
            );
          }
        }
      });
    }
  } finally {
    document.documentElement.removeAttribute('data-night');
    container.remove();
    sheet.remove();
  }

  const where = subElement ? `${path}, sub-element` : path;

  return targets.flatMap((target, index) =>
    mismatches[index].length === 0
      ? []
      : [
          [
            `${where}: ${JSON.stringify(target.map)}`,
            ...mismatches[index],
            ...(target.css ? [`  CSS:\n${target.css}`] : []),
          ].join('\n'),
        ],
  );
}

/** Two styles one handler reads: a map each, or a plain value. */
export type SiblingStyles = [min: OracleMap | string, max: OracleMap | string];

/**
 * Render `minWidth` and `maxWidth` together and return one message per pair
 * where either misbehaves in some state.
 *
 * One handler reads both styles, so it runs once per combination of their
 * entries. Each style must still resolve by its own map in every state,
 * whatever the other one is there: a map without the default state `_` sets
 * nothing outside its states, and must not unset its sibling with it.
 *
 * Oracle values become lengths (`'2'` is `20px`). Where a style resolves to
 * nothing, the property computes to what an unstyled element has.
 */
export function checkSiblings(
  pairs: SiblingStyles[],
  path: 'pipeline' | 'runtime',
): string[] {
  const container = document.createElement('div');
  const sheet = document.createElement('style');
  const toLength = <T extends OracleValue>(value: T) => value && `${value}0px`;
  const toStyle = (style: OracleMap | string) =>
    typeof style === 'string'
      ? toLength(style)
      : Object.fromEntries(
          Object.entries(style).map(([key, value]) => [key, toLength(value)]),
        );
  const resolve = (style: OracleMap | string, state: OracleState) =>
    toLength(typeof style === 'string' ? style : resolveStateMap(style, state));

  const targets = pairs.map(([min, max], index) => {
    const target = mountTarget({}, false);
    container.append(target.parent);

    const styles = { minWidth: toStyle(min), maxWidth: toStyle(max) } as Styles;
    if (path === 'pipeline') {
      const className = `sb${index}`;
      target.css = formatRules(renderStyles(styles).rules, className);
      target.root.className = className;
    } else {
      target.root.className = computeStyles(styles).className;
    }

    return target;
  });

  const bare = document.createElement('div');
  container.append(bare);
  sheet.textContent = targets.map((t) => t.css).join('\n');
  document.head.append(sheet);
  document.body.append(container);

  const unstyled = getComputedStyle(bare);
  const none = { min: unstyled.minWidth, max: unstyled.maxWidth };
  const mismatches = targets.map(() => [] as string[]);

  try {
    for (const state of allOracleStates()) {
      applyState(targets, state);

      targets.forEach((target, index) => {
        if (mismatches[index].length >= REPORTED_STATES) return;

        const [min, max] = pairs[index];
        const computed = getComputedStyle(target.styled);
        const expected = `${resolve(min, state) ?? none.min} / ${resolve(max, state) ?? none.max}`;
        const actual = `${computed.minWidth} / ${computed.maxWidth}`;

        if (actual !== expected) {
          mismatches[index].push(
            `    ${describeState(state)}: expected ${expected}, got ${actual}`,
          );
        }
      });
    }
  } finally {
    document.documentElement.removeAttribute('data-night');
    container.remove();
    sheet.remove();
  }

  return targets.flatMap((target, index) =>
    mismatches[index].length === 0
      ? []
      : [
          [
            `${path}: ${JSON.stringify(pairs[index])}`,
            ...mismatches[index],
            ...(target.css ? [`  CSS:\n${target.css}`] : []),
          ].join('\n'),
        ],
  );
}

/** Declare suites with a clean pipeline and stylesheet around each test. */
export function describeStatePriority(suites: () => void): void {
  describe('state map priority (checked against the browser cascade)', () => {
    let restoreWarnings: () => void;

    beforeEach(() => {
      clearPipelineCache();
      // Misplaced defaults and the like warn by design; that is not what these
      // tests are about.
      restoreWarnings = setWarningHandler(vi.fn());
    });

    afterEach(() => {
      restoreWarnings();
      destroy();
    });

    suites();
  });
}

export const MOD_ATOMS = ['alpha', 'beta', 'gamma', 'd'];
export const ALL_ATOMS = [
  ...MOD_ATOMS,
  ...MOD_ATOMS,
  'theme',
  'theme=dark',
  'theme=light',
  ':has(> [data-inner])',
  '@root(night)',
  '@parent(open)',
  '@media(w > 1px)',
  '@media(w > 99999px)',
  '@media(w < 99999px)',
  '@media(w < 1px)',
  '@media(1px < w < 99999px)',
  '@media(w > 200px)',
  '@media(w < 150em)',
  '@media(w > 150em)',
  '@media(screen)',
  '@media(print)',
  '@supports(display: grid)',
  '@supports(display: frobnicate)',
];

/** Everything a state can ask about one attribute. */
export const VALUE_ATOMS = [
  'alpha',
  'theme',
  'theme=dark',
  'theme=light',
  'theme=""',
  'theme^=d',
  'theme^=""',
  'theme$=t',
  'theme$=rk',
  'theme*=ar',
  'theme*=i',
];

/** `@starting` next to states that go into the selector or into an at-rule. */
export const STARTING_ATOMS = [
  '@starting',
  '@starting',
  'alpha',
  'beta',
  'theme=dark',
  '@parent(open)',
  '@media(w > 1px)',
  '@media(print)',
];

/** `count` random state maps, the same ones for the same `seed`. */
export function randomMaps(
  seed: number,
  count: number,
  operators: boolean,
  extraAtoms: string[] = [],
  atoms = operators ? ALL_ATOMS : MOD_ATOMS,
): OracleMap[] {
  const random = createRandom(seed);
  return Array.from({ length: count }, () =>
    randomStateMap(random, {
      atoms: [...atoms, ...extraAtoms],
      maxKeys: operators ? 5 : 7,
      values: ['1', '2', '3', false, null],
      operators,
      floorChance: 0.1,
    }),
  );
}

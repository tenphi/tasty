/**
 * Renders that write at-rules, with the rules that the page gets. The browser,
 * the collector and Server Components have to agree on them.
 */
import { computeStylesWith } from '../compute-styles';
import type { TastyConfig } from '../config';
import type { KeyframesSteps, PropertyDefinition } from '../injector/types';
import type { RequestScope } from '../rsc-cache';
import { emitCounterStyle } from '../style-functions/counter-style';
import { emitFunction } from '../style-functions/function';
import { emitGlobalStyles } from '../style-functions/global-styles';
import { emitKeyframes } from '../style-functions/keyframes';
import { emitProperty } from '../style-functions/property';
import type { Styles } from '../styles/types';

export type Render = (scope?: RequestScope) => unknown;

export interface AtRuleCase {
  title: string;
  config?: Partial<TastyConfig>;
  renders: Render[];
  /** Without `@keyframes` and without the default properties of Tasty. */
  rules: string[];
  /**
   * What a page of Server Components gets, where that differs. The collector
   * can't know their styles, so its configured styles are always the first. A
   * rule that is on the page stays, and a later one wins over it.
   */
  serverComponents?: string[];
  /**
   * What a page gets that only the browser renders, where that differs. It
   * knows all values, so one without a type needs no rule.
   */
  browserOnly?: string[];
}

export const angle = (initialValue: string): PropertyDefinition => ({
  syntax: '<angle>',
  inherits: false,
  initialValue,
});

const element =
  (styles: Styles): Render =>
  (scope) =>
    computeStylesWith(styles, undefined, scope);

const globalStyles =
  (styles: Styles, selector = '.page'): Render =>
  (scope) =>
    emitGlobalStyles(selector, styles, undefined, scope);

const useProperty =
  (token: string, definition: PropertyDefinition): Render =>
  (scope) =>
    emitProperty(token, definition, scope);

const useKeyframes =
  (steps: KeyframesSteps, name?: string): Render =>
  (scope) =>
    emitKeyframes(steps, name ? { name } : undefined, undefined, scope);

/** Without at-rules. The first style also brings the configured ones. */
const other = element({ order: 1 });

const defined = (initialValue: string, name = '--rot') =>
  `@property ${name} { syntax: "<angle>"; inherits: false; initial-value: ${initialValue}; }`;
const typed = (syntax: string, initialValue: string, name = '--rot') =>
  `@layer tastyle.types { @property ${name} { syntax: "${syntax}"; inherits: true; initial-value: ${initialValue}; } }`;
const untyped = (name: string) =>
  `@layer tastyle { @property ${name} { syntax: "*"; inherits: true; } }`;
const angleType = typed('<angle>', '0deg');
const lengthType = typed('<length-percentage>', '0px');

const definition = { '@property': { $rot: angle('10deg') } };
const spin = { from: { $rot: '0deg' }, to: { $rot: '1turn' } };
const animated = { animation: 'spin 1s', '@keyframes': { spin } };
const turn = { to: { $a: '$rot' } };
const grow = { to: { $b: '1em' } };
const turning = { animation: 'turn 1s', '@keyframes': { turn } };

const tinted = (token: string) => `rgb(from red r g b / ${token})`;

/** A token without a type, one that refers to it, and one that refers to that. */
const chain = [
  element({ '#text': 'light-dark(black, white)' }),
  element({ '#link': '#text' }),
  element({ '#label': '#link' }),
];

/** A definition, references to it, and a value that depends on the element. */
const late = [
  element({ '@property': { $a: angle('10deg') }, $a: '30deg' }),
  element({ '#c': tinted('$a'), '#d': tinted('$b') }),
  element({ $a: '1em' }),
];

/** Every order of three renders. */
const orders = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

const mark = (symbols: string) => ({ system: 'cyclic', symbols });
const font = { src: 'url(/brand.woff2)' };
const double = { args: ['$value'], result: 'calc(2 * $value)' };
const atRules: Styles = {
  '@font-face': { Brand: [font, { ...font, fontWeight: 700 }] },
  '@counter-style': { mark: mark('"-"') },
  '@function': { $$double: double },
};
const atRulesCSS = [
  '@font-face { font-family: "Brand"; src: url(/brand.woff2); }',
  '@font-face { font-family: "Brand"; src: url(/brand.woff2); font-weight: 700; }',
  '@counter-style mark { system: cyclic; symbols: "-"; }',
  '@function --double(--value) { result: calc(2 * var(--value)); }',
];

export const atRuleCases: AtRuleCase[] = [
  // What styles define.
  {
    title: 'the at-rules of a style',
    renders: [element({ ...definition, ...atRules, order: 1 })],
    rules: [defined('10deg'), ...atRulesCSS],
  },
  {
    title: 'the at-rules of useGlobalStyles()',
    renders: [globalStyles({ ...definition, ...atRules, $rot: '30deg' })],
    rules: [defined('10deg'), ...atRulesCSS],
  },
  {
    title: 'useGlobalStyles() with at-rules only',
    renders: [globalStyles({ ...definition, ...atRules }), other],
    rules: [defined('10deg'), ...atRulesCSS],
  },
  {
    title: 'the at-rules of configured global styles',
    config: {
      globalStyles: { '.page': { ...definition, ...atRules, $rot: '30deg' } },
    },
    renders: [other],
    rules: [defined('10deg'), ...atRulesCSS],
  },
  {
    title: 'configured global styles with at-rules only',
    config: { globalStyles: { '.page': { ...definition, ...atRules } } },
    renders: [other],
    rules: [defined('10deg'), ...atRulesCSS],
  },
  {
    title: 'other rules with the names of configured ones',
    config: {
      counterStyles: { mark: mark('"."') },
      functions: { $$double: { ...double, result: '$value' } },
      globalStyles: { '.page': { '@counter-style': { dash: mark('"."') } } },
    },
    renders: [
      other,
      globalStyles({ ...atRules, '@font-face': undefined }),
      (scope) => emitCounterStyle(mark('"-"'), { name: 'dash' }, scope),
    ],
    rules: [
      ...atRulesCSS.slice(2),
      '@counter-style dash { system: cyclic; symbols: "-"; }',
    ],
    // The page has the configured ones too, and the later rule applies.
    serverComponents: [
      ...atRulesCSS.slice(2),
      '@counter-style dash { system: cyclic; symbols: "-"; }',
      '@counter-style mark { system: cyclic; symbols: "."; }',
      '@counter-style dash { system: cyclic; symbols: "."; }',
      '@function --double(--value) { result: var(--value); }',
    ],
  },

  // The first definition of a property wins, after the configured one. A type
  // that a value shows is no definition.
  {
    title: 'configured, and useGlobalStyles() defines it',
    config: { properties: { $rot: angle('45deg') } },
    renders: [globalStyles(definition), other],
    rules: [defined('45deg')],
  },
  {
    title: 'configured, and configured global styles define it',
    config: {
      properties: { $rot: angle('45deg') },
      globalStyles: { '.page': definition },
    },
    renders: [other],
    rules: [defined('45deg')],
  },
  {
    title: 'defined by configured global styles, and by a later style',
    config: { globalStyles: { '.page': definition } },
    renders: [
      other,
      element({ '@property': { $rot: angle('20deg') }, order: 2 }),
      useProperty('$rot', angle('20deg')),
      element({ $rot: '30deg' }),
    ],
    rules: [defined('10deg')],
  },
  {
    title: 'defined by useGlobalStyles(), and by a later style',
    renders: [
      globalStyles(definition),
      element({ '@property': { $rot: angle('20deg') }, order: 1 }),
    ],
    rules: [defined('10deg')],
  },
  {
    title: 'defined by useGlobalStyles() after a style that shows its type',
    renders: [element({ $rot: '30deg' }), globalStyles(definition)],
    rules: [defined('10deg')],
  },
  {
    title: 'defined by configured global styles after a configured token',
    config: {
      tokens: { $rot: '30deg' },
      globalStyles: { '.top': { $rot: '30deg' }, '.page': definition },
    },
    renders: [other],
    rules: [defined('10deg')],
  },
  {
    title: 'a configured token that the first style defines',
    config: { tokens: { $rot: '30deg' } },
    renders: [element({ ...definition, order: 1 })],
    rules: [defined('10deg')],
  },
  {
    title: 'a configured token that useProperty() defines before any style',
    config: { tokens: { $rot: '30deg' } },
    renders: [
      (scope) => emitFunction('$$double', double, undefined, scope),
      useProperty('$a', angle('10deg')),
      useProperty('$rot', angle('10deg')),
      other,
    ],
    rules: [atRulesCSS[3], defined('10deg'), defined('10deg', '--a')],
  },
  {
    title: 'a configured token that a later style defines',
    config: { tokens: { $rot: '30deg' } },
    renders: [other, element({ ...definition, order: 1 })],
    rules: [defined('10deg')],
  },

  // The types that values show.
  {
    title: 'the values of a style',
    renders: [element({ $rot: '30deg', '#tint': 'red', $gap: '2px' })],
    rules: [angleType, typed('<color>', 'transparent', '--tint-color')],
  },
  {
    title: 'the values of configured tokens and global styles',
    config: {
      tokens: { $rot: '30deg', '#tint': 'red', $gap: '2px' },
      globalStyles: { '.page': { $rot: '30px', $size: '30px' } },
    },
    renders: [other, element({ $size: '3rem', '#tint': 'blue' })],
    rules: [
      untyped('--rot'),
      typed('<color>', 'transparent', '--tint-color'),
      typed('<length-percentage>', '0px', '--size'),
    ],
  },
  {
    title: 'the keyframes of a style',
    renders: [element(animated)],
    rules: [angleType],
  },
  {
    title: 'keyframes that nothing animates',
    config: { keyframes: { spin } },
    renders: [
      element({ '@keyframes': { spin }, order: 1 }),
      globalStyles({ '@keyframes': { spin }, order: 1 }),
    ],
    rules: [],
  },
  {
    title: 'configured keyframes that a style animates',
    config: { keyframes: { spin } },
    renders: [other, element({ animation: 'spin 1s' })],
    rules: [angleType],
  },
  {
    title: 'configured keyframes that configured global styles animate',
    config: {
      keyframes: { spin },
      globalStyles: { '.page': { animation: 'spin 1s' } },
    },
    renders: [other],
    rules: [angleType],
  },
  {
    title: 'the keyframes of useGlobalStyles()',
    renders: [globalStyles(animated)],
    rules: [angleType],
  },
  {
    title: 'configured keyframes that useGlobalStyles() animates',
    config: { keyframes: { spin } },
    renders: [globalStyles({ animation: 'spin 1s' })],
    rules: [angleType],
  },
  {
    title: 'useKeyframes()',
    renders: [useKeyframes(spin), other],
    rules: [angleType],
  },
  {
    title: 'useKeyframes() with a name',
    renders: [useKeyframes(spin, 'spin'), other],
    rules: [angleType],
  },
  {
    title: 'useKeyframes() with a configured property',
    config: { properties: { $rot: angle('45deg') } },
    renders: [useKeyframes(spin), other],
    rules: [defined('45deg')],
  },
  {
    title: 'useKeyframes() before a style that defines the property',
    renders: [useKeyframes(spin), element({ ...definition, order: 1 })],
    rules: [defined('10deg')],
  },
  {
    title: 'a style that defines the property, its keyframes and a value',
    renders: [element({ ...animated, ...definition, $rot: '30deg' })],
    rules: [defined('10deg')],
  },
  {
    title: 'keyframes and a value of another type in one style',
    renders: [element({ ...animated, $rot: '30px' })],
    rules: [untyped('--rot')],
  },
  {
    title: 'keyframes and a value of another type in useGlobalStyles()',
    renders: [globalStyles({ ...animated, $rot: '30px' })],
    rules: [untyped('--rot')],
  },
  {
    title: 'two styles with values of different types',
    renders: [element({ $rot: '30px' }), element({ $rot: '30deg' })],
    rules: [untyped('--rot')],
  },
  {
    title: 'a value with no type in another state',
    renders: [
      element({
        $a: { _: '0px', hovered: 'auto' },
        $b: { _: '1px 2px', hovered: '1px' },
        $c: { _: '1px', hovered: '0', active: 'inherit', focused: '(1px * 2)' },
      }),
    ],
    rules: [
      untyped('--a'),
      untyped('--b'),
      typed('<length-percentage>', '0px', '--c'),
    ],
  },
  {
    title: 'a value with no type in another style',
    config: {
      tokens: { $a: '280px', $b: { _: '1px', '@media(print)': 'none' } },
      presets: {
        t1: {
          fontSize: '16px',
          lineHeight: 1.5,
          fontWeight: { _: '400', '@media(print)': 'bold' },
        },
      },
    },
    renders: [
      element({ $a: 'auto', $c: 'auto', $d: 'auto' }),
      element({ $c: '1px', $e: '$c' }),
    ],
    rules: [
      ...['--a', '--b', '--c', '--d', '--e', '--t1-font-weight'].map(untyped),
      typed('<length-percentage>', '0px', '--t1-font-size'),
      typed('<number> | <length-percentage>', '0', '--t1-line-height'),
    ],
    browserOnly: [
      ...['--a', '--b', '--c', '--e', '--t1-font-weight'].map(untyped),
      typed('<length-percentage>', '0px', '--t1-font-size'),
      typed('<number> | <length-percentage>', '0', '--t1-line-height'),
    ],
  },

  // A value that depends on the element that uses it.
  {
    title: 'values that depend on the element',
    config: { tokens: { $a: '1em' } },
    renders: [
      element({ $b: '2lh', $c: { _: '1px', hovered: '1cqw' } }),
      element({
        '#d': 'light-dark(#purple, #dark)',
        '@keyframes': { grow: { to: { $e: '1em' } } },
        animation: 'grow 1s',
      }),
      globalStyles({ $f: '0 1ex', Icon: { $g: '1ch' } }),
    ],
    rules: ['--a', '--b', '--c', '--d-color', '--e', '--f', '--g'].map(untyped),
  },
  {
    title: 'a value that depends on the element, after one with a type',
    config: { tokens: { $a: '1px' } },
    renders: [
      element({ $b: '1px' }),
      element({ $a: '1em', $b: '1em', order: 1 }),
    ],
    rules: ['--a', '--b'].map(untyped),
  },
  {
    title: 'a value that depends on the element, before one with a type',
    config: { tokens: { $a: '1em' } },
    renders: [
      element({ $b: '1em' }),
      element({ $a: '1px', $b: '1px', order: 1 }),
    ],
    rules: ['--a', '--b'].map(untyped),
  },
  {
    title: 'a value that depends on the element, with a definition',
    config: { properties: { $rot: angle('45deg') } },
    renders: [
      element({ $rot: '1em' }),
      element({ '@property': { $a: angle('10deg') }, $a: '1em' }),
      element({ $b: '1em' }),
      useProperty('$b', angle('10deg')),
    ],
    rules: [
      defined('45deg'),
      ...['--a', '--b'].map((name) => defined('10deg', name)),
    ],
  },
  {
    title: 'references to a value that depends on the element',
    renders: [
      element({
        $a: '1em',
        $b: '($a * 2)',
        $c: '$b',
        '#d': '#e.5',
        '#e': 'Canvas',
      }),
    ],
    rules: ['--a', '--b', '--c', '--d-color', '--e-color'].map(untyped),
  },
  ...orders.map((order) => ({
    title: `references in three styles to such a value, in the order ${order}`,
    renders: order.map((index) => chain[index]),
    rules: ['--label-color', '--link-color', '--text-color'].map(untyped),
  })),
  {
    title: 'references to a configured token with such a value',
    config: {
      tokens: { '#text': 'light-dark(black, white)', '#link': '#text' },
    },
    renders: [
      useKeyframes({ to: { '#a': '#link' } }),
      element({ '#b': 'color-mix(in oklab, red, #text)' }),
      element({ Icon: { '#c': '#link.5' }, $d: '0 0 2px #b' }),
      element({ '#e': '(#missing, #c)' }),
      globalStyles({ '#f': '#link' }),
    ],
    rules: [
      ...['--a', '--b', '--c', '--e', '--f', '--link', '--text'].map((name) =>
        untyped(`${name}-color`),
      ),
      untyped('--d'),
    ],
  },
  {
    title: 'configured references to a token that gets such a value later',
    config: { tokens: { '#link': '#text', '#text': 'black', $size: '$pad' } },
    renders: [
      useKeyframes({ to: { $pad: '1em' } }),
      element({ '#label': '#link' }),
      element({ '#text': 'light-dark(black, white)' }),
    ],
    rules: [
      ...['--label-color', '--link-color', '--text-color'].map(untyped),
      ...['--pad', '--size'].map(untyped),
    ],
  },
  {
    title: 'references in a circle, and one of them gets such a value',
    renders: [
      element({ '#a': '#b' }),
      element({ '#b': '#a' }),
      element({ '#c': '#c' }),
      element({ '#b': 'Canvas' }),
    ],
    rules: [
      ...['--a-color', '--b-color'].map(untyped),
      typed('<color>', 'transparent', '--c-color'),
    ],
  },
  {
    title: 'a type from a reference to a property that has none later',
    renders: [
      element({ $a: '$b', $b: '1px' }),
      globalStyles({ animation: 'grow 1s', '@keyframes': { grow } }),
    ],
    rules: ['--a', '--b'].map(untyped),
  },
  {
    title: 'references to a property with a configured type',
    config: {
      properties: { '#text': {}, $rot: angle('45deg') },
      tokens: { '#text': 'light-dark(black, white)', '#link': '#text' },
    },
    renders: [
      element({ '#label': '#text' }),
      element({ $rot: '1em', '#a': tinted('$rot') }),
    ],
    rules: [
      '@property --text-color { syntax: "<color>"; inherits: true; initial-value: transparent; }',
      defined('45deg'),
      ...['--a', '--label', '--link'].map((name) =>
        typed('<color>', 'transparent', `${name}-color`),
      ),
    ],
  },
  {
    title: 'references to a property that is defined without a type',
    config: {
      properties: { $pad: { syntax: '*' }, $gutter: { syntax: '*' } },
      tokens: { $pad: '1em', $inner: '$pad' },
    },
    renders: [
      element({ $inner: '10px' }),
      element({ '$title-line-height': '$pad' }),
      element({ '#a': tinted('$gutter') }),
      element({ $gutter: '1em' }),
      element({ '@property': { $b: { syntax: '*' } }, $b: '1em' }),
      element({ '#c': tinted('$b') }),
    ],
    rules: [
      ...['--b', '--gutter', '--pad'].map(
        (name) => `@property ${name} { syntax: "*"; inherits: true; }`,
      ),
      ...['--a-color', '--c-color', '--inner', '--title-line-height'].map(
        untyped,
      ),
    ],
  },
  {
    title: 'a reference to a length that is defined without a type',
    config: { properties: { $pad: { syntax: '*' } }, tokens: { $pad: '4px' } },
    renders: [element({ '$title-line-height': '$pad' })],
    rules: [
      '@property --pad { syntax: "*"; inherits: true; }',
      typed('<number> | <length-percentage>', '0', '--title-line-height'),
    ],
  },
  // A definition of a component can come after the reference, so it has no say.
  ...orders.map((order) => ({
    title: `references to a property of '@property', in the order ${order}`,
    config: {
      globalStyles: { '.a': { '@property': { $b: angle('5deg') }, $b: '1em' } },
    },
    renders: order.map((index) => late[index]),
    rules: [
      defined('10deg', '--a'),
      defined('5deg', '--b'),
      ...['--c-color', '--d-color'].map(untyped),
    ],
  })),

  // A reference to another property.
  {
    title: 'references before and after the property that they refer to',
    renders: [element({ $a: '$b', $b: '30deg', $c: '$b' })],
    rules: ['--a', '--b', '--c'].map((name) => typed('<angle>', '0deg', name)),
  },
  {
    title: 'references in useGlobalStyles()',
    renders: [globalStyles({ $a: '$rot', $rot: '30deg', $z: '$a' })],
    rules: [
      angleType,
      typed('<angle>', '0deg', '--a'),
      typed('<angle>', '0deg', '--z'),
    ],
  },
  {
    title: 'references in configured tokens',
    config: { tokens: { $a: '$rot', $rot: '30deg', $z: '$rot' } },
    renders: [other],
    rules: [
      angleType,
      typed('<angle>', '0deg', '--a'),
      typed('<angle>', '0deg', '--z'),
    ],
  },
  {
    title: 'keyframes that refer to a token of the element',
    renders: [
      element({ ...turning }),
      element({ ...turning, $rot: '30deg' }),
      globalStyles({ ...turning, $rot: '3rad' }),
    ],
    rules: [angleType, typed('<angle>', '0deg', '--a')],
  },
  {
    title: 'keyframes that refer to a token with another type in another style',
    renders: [
      element({ $rot: '30px' }),
      element({ ...turning, $rot: '30deg' }),
    ],
    rules: ['--a', '--rot'].map(untyped),
  },
  {
    title: 'a reference to a token that only the keyframes of the element set',
    renders: [element({ ...animated, $a: '$rot' })],
    rules: [angleType, typed('<angle>', '0deg', '--a')],
  },
  {
    title: 'a reference to a token that only keyframes set, in global styles',
    config: { globalStyles: { '.page': { ...animated, $a: '$rot' } } },
    renders: [globalStyles({ ...animated, $b: '$rot' })],
    rules: ['--a', '--b', '--rot'].map((name) =>
      typed('<angle>', '0deg', name),
    ),
  },
  {
    title: 'a sub-element that refers to a token of the element',
    renders: [
      element({ $rot: '30deg', Icon: { $b: '$rot' } }),
      element({ ...turning, $rot: '30deg', Icon: { $b: '$rot' } }),
    ],
    rules: [angleType, typed('<angle>', '0deg', '--a')],
  },
  {
    title: 'keyframes that refer to a token of the element, in global styles',
    config: { globalStyles: { '.page': { ...turning, $rot: '30px' } } },
    renders: [globalStyles({ ...turning, $rot: '3rem' })],
    rules: [lengthType, typed('<length-percentage>', '0px', '--a')],
  },
  {
    title: 'references to properties that have a rule already',
    config: { properties: { $b: angle('45deg') }, tokens: { $c: '30deg' } },
    renders: [
      useProperty('$a', angle('10deg')),
      element({ $rot: '1deg', $gap: '1px' }),
      element({ $a: '1deg', $m: '$a' }),
      element({ $b: '1deg', $n: '$b' }),
      element({ $c: '1deg', $o: '$c' }),
      element({ $rot: '1deg', $p: '$rot' }),
      element({ $gap: '1px', $q: '$gap' }),
    ],
    rules: [
      defined('10deg', '--a'),
      defined('45deg', '--b'),
      ...['--c', '--rot', '--m', '--n', '--o', '--p'].map((name) =>
        typed('<angle>', '0deg', name),
      ),
      typed('<length-percentage>', '0px', '--q'),
    ],
  },
  {
    title: 'a reference to a property that only other styles set',
    config: { tokens: { $a: '$rot', $size: '30px' } },
    renders: [
      element({ $b: '$rot' }),
      useKeyframes({ to: { $c: '$rot' } }),
      element({ $rot: '30deg' }),
      element({ $d: '$rot' }),
      globalStyles({ $e: '$size' }),
      element({ $f: '$gap' }),
    ],
    rules: [angleType, typed('<length-percentage>', '0px', '--size')],
  },
  {
    title: 'a configured token that refers to a property defined before it',
    config: { tokens: { $a: '$rot', $rot: '30deg' } },
    renders: [useProperty('$rot', angle('10deg')), other],
    rules: [defined('10deg'), typed('<angle>', '0deg', '--a')],
  },

  {
    title: 'autoPropertyTypes: false',
    config: {
      autoPropertyTypes: false,
      keyframes: { spin },
      tokens: { $a: '30deg', '#tint': 'red', '#link': '#text' },
      globalStyles: {
        '.a': { $b: '30deg', animation: 'spin 1s' },
        '.b': { '@property': { $c: angle('10deg') } },
      },
    },
    renders: [
      useKeyframes(spin),
      useKeyframes(spin, 'spin'),
      element({ $d: '30deg', animation: 'spin 1s' }),
      globalStyles({ $e: '30deg', ...animated }),
      element({ '@property': { $f: angle('10deg') }, order: 1 }),
      ...chain,
    ],
    rules: [defined('10deg', '--c'), defined('10deg', '--f')],
  },
];

const AT_RULE =
  /@(?:property|type|untype|font-face|counter-style|function)[^{}]*\{[^{}]*\}/g;
const TYPE_LAYER =
  /@layer tastyle(\.types)? \{((?:\s*@property[^{}]*\{[^{}]*\})+)\s*\}/g;
const nameOf = (rule: string) => /^@\w+ (--[\w-]+)/.exec(rule)?.[1];

/**
 * The at-rules in a CSS text that apply, the same ones as in `AtRuleCase`,
 * sorted. The `@property` rules in a layer are types, named `@type` here, or
 * `@untype` for a property without one. A definition wins over both, and
 * `@untype` over `@type`.
 */
export function atRulesIn(css: string, defaults?: ReadonlySet<string>) {
  const rules =
    css
      .replace(TYPE_LAYER, (_, isType: string | undefined, types: string) =>
        types.replaceAll('@property', isType ? '@type' : '@untype'),
      )
      .match(AT_RULE) ?? [];
  const has = (rule: string, kind: string) =>
    rules.some((other) => other.startsWith(`@${kind} ${nameOf(rule)} `));

  return rules
    .filter((rule) => !defaults?.has(rule))
    .filter((rule) => !/^@(un)?type/.test(rule) || !has(rule, 'property'))
    .filter((rule) => !rule.startsWith('@type') || !has(rule, 'untype'))
    .map((rule) =>
      // The browser writes the quotes of `@font-face` in its own way.
      rule.startsWith('@font-face') ? rule.replaceAll('"', '') : rule,
    )
    .sort();
}

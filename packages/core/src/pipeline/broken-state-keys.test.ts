/**
 * State keys that Tasty can't read. The rest of the map must work as if the key
 * were not there.
 */

import { resetConfig } from '../config';
import type { Styles } from '../styles/types';

import { clearPipelineCache, renderStyles } from '.';
import { clearParseCache } from './parseStateKey';
import { setWarningHandler } from './warnings';
import { setGlobalPredefinedStates } from '../states';
import { resetStyleWarnings } from '../utils/warnings';

let warnings: Set<string>;
let restoreWarnings: () => void;

beforeEach(() => {
  setGlobalPredefinedStates({
    '@mobile': '@media(w < 768px)',
    '@odd': 'hovered focused',
    '@outer': '@odd & pressed',
    '@loop-a': '@loop-b | hovered',
    '@loop-b': '@loop-a',
    '@empty': '',
  });
  clearParseCache();
  clearPipelineCache();
  warnings = new Set();
  restoreWarnings = setWarningHandler(({ message }) => {
    warnings.add(message);
  });
});

afterEach(() => {
  restoreWarnings();
  resetConfig();
  clearParseCache();
  clearPipelineCache();
});

function render(styles: Record<string, unknown>) {
  return renderStyles(styles as Styles, '.t');
}

const CASES: [key: string, problem: string][] = [
  // No notation
  [' ', 'a state is missing at the end'],
  ['1st', 'cannot read "1"'],
  ['$x', 'cannot read "$"'],
  ['.-5', 'cannot read ".-5"'],
  ['alpha + beta', 'cannot read "+"'],
  ['alpha beta', 'there is no operator before "beta"'],
  ['alpha (beta)', 'there is no operator before "("'],
  ['alpha)', 'nothing opens the ")"'],
  ['size=', '"=" needs a value right after it: size=large'],
  ['size = large', '"=" needs a value right after it: size=large'],
  ['size==large', 'write "=" instead of "=="'],
  ['size="large', 'cannot read "=""'],
  ['size!=large', 'write "!size=large" instead of "size!=large"'],
  [
    'alpha & (size !== "a b")',
    `write "!size="a b"" instead of "size !== "a b""`,
  ],
  ['w < 600px', 'a query goes in @media(…) or @(…)'],
  ['size>=2', 'a modifier has no ">". Write each value: size=3 | size=4'],
  [
    '::before',
    `a pseudo-element is a sub-element: Before: { $: '&::before', … }`,
  ],
  [
    '@own(alpha & ::part(label))',
    `a pseudo-element is a sub-element: PartLabel: { $: '&::part(label)', … }`,
  ],
  ['> alpha', 'another element is a sub-element with a "$", not a state'],
  [
    '&:hover',
    'write ":hover", or "@own(:hover)" in a sub-element, instead of "&:hover"',
  ],
  [
    '&::placeholder',
    `a pseudo-element is a sub-element: Placeholder: { $: '&::placeholder', … }`,
  ],
  [
    '&:hover::before',
    `a pseudo-element is a sub-element: Before: { $: '&::before', … }`,
  ],
  // Operators
  ['alpha &', 'a state is missing at the end'],
  ['& alpha', 'a state is missing before "&"'],
  ['alpha | & beta', 'a state is missing before "&"'],
  ['!', 'a state is missing at the end'],
  ['()', 'a state is missing before ")"'],
  ['alpha || beta', 'write "|" instead of "||"'],
  ['alpha && beta', 'write "&" instead of "&&"'],
  ['_ & alpha', '"_" and "__" can\'t be combined with other states'],
  ['__ | alpha', '"_" and "__" can\'t be combined with other states'],
  // Parentheses
  ['(alpha', 'a ")" is missing'],
  ['alpha & (beta', 'a ")" is missing'],
  [':is(.a', 'a ")" is missing'],
  ['@own(:hover', 'a ")" is missing'],
  ['@media(w < 600px', 'a ")" is missing'],
  // Names
  ['aria-expanded', 'write [aria-expanded="true"] instead of aria-expanded'],
  [
    'alpha & !aria-current=page',
    'write [aria-current="page"] instead of aria-current=page',
  ],
  ['data-state=open', 'write state=open instead of data-state=open'],
  ['data-size^="x"', 'write size^="x" instead of data-size^="x"'],
  ['@parent(data-open)', 'write open instead of data-open'],
  [
    '@typo',
    '"@typo" is not defined in configure({ states }) or in these styles',
  ],
  [
    '!@typo',
    '"@typo" is not defined in configure({ states }) or in these styles',
  ],
  [
    'alpha | @typo',
    '"@typo" is not defined in configure({ states }) or in these styles',
  ],
  [
    '@odd',
    '"@odd" is "hovered focused": there is no operator before "focused"',
  ],
  [
    'alpha | @outer',
    '"@odd" is "hovered focused": there is no operator before "focused"',
  ],
  ['@empty', '"@empty" is "": a state is missing at the end'],
  [
    '@typo(x)',
    `Tasty has no state "@typo(…)", and an alias can't have parentheses`,
  ],
  [
    '@mobile(alpha)',
    `Tasty has no state "@mobile(…)", and an alias can't have parentheses`,
  ],
  ['@container(w < 9px)', 'write @(…) instead of @container'],
  ['@loop-a', '"@loop-a" is circular: @loop-a → @loop-b → @loop-a'],
  ['alpha | @loop-a', '"@loop-a" is circular: @loop-a → @loop-b → @loop-a'],
  // Queries
  ['@media()', '"@media()" is empty'],
  ['@supports( )', '"@supports( )" is empty'],
  ['@()', '"@()" is empty'],
  ['alpha & @media(w < 600)', 'a length needs a unit: w < 600px'],
  [
    'alpha & @media(is < 40x)',
    '"is" is the size of a container: @(is < 40x). For the screen, write "w"',
  ],
  ['@media (w < 600px)', 'remove the space in "@media ("'],
  ['@ (w < 600px)', 'remove the space in "@ ("'],
  ['alpha & :not (beta)', 'remove the space in ":not ("'],
  ['@Media(w < 600px)', 'write @media(…) instead of @Media(…)'],
  ['@(card)', 'a container name needs a condition: @(card, w < 400px)'],
  // States of an element
  ['@own()', '"@own()" is empty'],
  [':is()', '":is()" is empty'],
  ['alpha & :not( )', '":not( )" is empty'],
  ['@root( )', '"@root( )" is empty'],
  ['@parent()', '"@parent()" is empty'],
  ['@parent(, >)', '"@parent(, >)" is empty'],
  ['@own(:hover &)', 'a state is missing at the end'],
  ['@parent(Group > Item)', 'for the direct parent, write @parent(Group, >)'],
  ['@parent(> .item)', 'for the direct parent, write @parent(.item, >)'],
  ['@parent(alpha, >, 2)', 'for the direct parent, write @parent(alpha, >)'],
  ['@parent(alpha beta)', 'there is no operator before "beta"'],
  [
    '@own(:hover | @media(print))',
    '@own() can\'t contain "@media(print)". Write @own(…) | @media(print)',
  ],
  [
    '@root(alpha & !@mobile)',
    '@root() can\'t contain "@mobile". Write @root(…) & @mobile',
  ],
  [
    '@parent(@(w < 1px), >)',
    '@parent() can\'t contain "@(w < 1px)". Write @parent(…) & @(w < 1px)',
  ],
  [
    '@root(alpha & @parent(beta))',
    '@root() can\'t contain "@parent(beta)". Write @root(…) & @parent(beta)',
  ],
  [
    '@own(@starting)',
    '@own() can\'t contain "@starting". Write @own(…) & @starting',
  ],
];

describe('a state key that Tasty cannot read', () => {
  it.each(CASES)('ignores %j', (key, problem) => {
    expect(render({ fill: { _: '#a', gamma: '#b', [key]: '#c' } })).toEqual(
      render({ fill: { _: '#a', gamma: '#b' } }),
    );
    expect([...warnings]).toEqual([
      `State key "${key}" is not valid: ${problem}. Tasty ignores this key.`,
    ]);
  });

  // Keys whose value changes nothing are dropped before any key is read.
  it.each(CASES)('keeps the other states next to %j', (key) => {
    const states = { _: '#a', alpha: '#b', 'alpha & beta': '#c' };

    for (const value of Object.values(states)) {
      expect(render({ fill: { ...states, [key]: value } })).toEqual(
        render({ fill: states }),
      );
    }
  });

  it('is ignored in a map without a default, and on a pseudo-element', () => {
    expect(render({ fill: { gamma: '#b', '@typo': '#c' } })).toEqual(
      render({ fill: { gamma: '#b' } }),
    );
    expect(render({ fill: { '@typo': '#c' } })).toEqual([]);
    expect(render({ display: 'grid', hide: { '@typo': true } })).toEqual(
      render({ display: 'grid' }),
    );
    expect(
      render({ '&::before': { fill: { _: '#a', '@own(:hover': '#c' } } }),
    ).toEqual(render({ '&::before': { fill: '#a' } }));
  });

  it('leaves the default over a floor', () => {
    expect(render({ fill: { __: '#a', _: '#b', '@typo': '#c' } })).toEqual(
      render({ fill: '#b' }),
    );
  });

  it('reads a name that only looks like the one of an attribute', () => {
    render({ fill: { 'aria | dataType | ariaExpanded=x | data': '#a' } });
    expect([...warnings]).toEqual([]);
  });

  it('names the key of a long "^" chain once', () => {
    render({ fill: { 'a ^ b ^ c ^ d': '#a' } });
    expect([...warnings]).toEqual([]);

    render({ fill: { 'x | a ^ b ^ c ^ d ^ e ^ f': '#a' } });
    expect([...warnings]).toEqual([
      `State key "x | a ^ b ^ c ^ d ^ e ^ f" joins more than 4 states with ` +
        `"^", and each one doubles its CSS. Write fewer, or set one modifier ` +
        `for all of them.`,
    ]);
  });

  it('quotes at most a short excerpt of a long key', () => {
    render({ fill: { _: '#a', [`alpha & ${'$'.repeat(10_000)}`]: '#b' } });

    const [warning] = warnings;
    expect(warning.length).toBeLessThan(400);
    expect(warning).toContain(`cannot read "${'$'.repeat(60)}…"`);
  });
});

describe('a key that is never true in a part', () => {
  it.each([
    'alpha | @root(beta & !beta)',
    'alpha | @own(beta & !beta)',
    'alpha | @parent(beta & !beta)',
    'alpha & !@root(beta & !beta)',
    'alpha & @root(beta | !beta)',
    'alpha | !@root(beta | !beta)',
  ])('keeps the default next to %s', (key) => {
    expect(render({ fill: { _: '#a', [key]: '#b' } })).toEqual(
      render({ fill: { _: '#a', alpha: '#b' } }),
    );
  });
});

describe('a state map as the value of a state', () => {
  it('is ignored', () => {
    vi.stubEnv('NODE_ENV', 'development');
    resetStyleWarnings();
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    const nested = { _: '#b', focused: '#c' };

    expect(
      render({ fill: { _: '#a', hovered: nested, pressed: '#d' } }),
    ).toEqual(render({ fill: { _: '#a', pressed: '#d' } }));
    expect(warn.mock.calls).toEqual([
      [
        '[Tasty] The state "hovered" of "fill" has a state map as its value. ' +
          'Tasty ignores it. Write each state as a key of its own: ' +
          '"hovered & focused".',
      ],
    ]);

    // "_" and "__" can't be combined with other states.
    warn.mockClear();
    render({ fill: { _: { _: '#b', focused: '#c' } } });
    expect(warn.mock.calls[0][0]).toMatch(/own: "focused"\.$/);

    warn.mockRestore();
    vi.unstubAllEnvs();
  });
});

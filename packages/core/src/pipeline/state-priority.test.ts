import { computeStyles } from '../compute-styles';
import { formatRules } from '../ssr/format-rules';
import type { Styles } from '../styles/types';
import type { OracleMap } from '../test/state-oracle';
import type { SiblingStyles } from '../test/state-priority';
import {
  checkPriority,
  checkSiblings,
  describeStatePriority,
} from '../test/state-priority';

import { renderStyles } from './index';

describeStatePriority(() => {
  describe('hand-written cases', () => {
    const CASES: [name: string, map: OracleMap][] = [
      // The reported bug: `gamma` has the default's value, and was merged
      // into `_` once the `&` key switched don't-care extraction on — losing
      // its priority over `alpha`.
      [
        'a later key equal to the default outranks an earlier key',
        { _: '1', alpha: '2', 'beta & alpha': '3', gamma: '1' },
      ],
      [
        'the same map without the compound key',
        { _: '1', alpha: '2', gamma: '1' },
      ],
      [
        'the same map with the never-matching workaround key',
        {
          _: '1',
          alpha: '2',
          'beta & alpha': '3',
          'gamma & alpha': '4',
          gamma: '1',
        },
      ],
      [
        'a later key equal to the default outranks an earlier compound key',
        { _: '1', 'alpha & beta': '2', gamma: '1', 'd & alpha': '3' },
      ],
      [
        'a genuine don’t-care atom (full truth table)',
        { _: '1', alpha: '2', beta: '1', 'alpha & beta': '2' },
      ],
      [
        'the truth table reordered so the single-atom key wins',
        { _: '1', 'alpha & beta': '2', alpha: '2', beta: '1' },
      ],
      [
        'a compound key equal to a later single key keeps its position',
        { _: '1', 'alpha & beta': '2', gamma: '3', beta: '2' },
      ],
      [
        'a full truth table with distinct values',
        { _: '1', alpha: '2', beta: '3', 'alpha & beta': '4' },
      ],
      [
        'the compound key authored first loses to both atoms',
        { _: '1', 'alpha & beta': '4', alpha: '2', beta: '3' },
      ],
      [
        'same-value keys interleaved with other values',
        { _: '1', alpha: '2', beta: '3', gamma: '2', 'alpha & d': '1' },
      ],
      [
        'a long cascade where later keys repeat earlier values',
        {
          _: '1',
          alpha: '2',
          'alpha & beta': '3',
          beta: '1',
          gamma: '2',
          'gamma & d': '1',
          d: '3',
        },
      ],
      [
        'keys with the same atoms in a different order',
        { _: '1', 'alpha & beta': '2', gamma: '3', 'beta & alpha': '4' },
      ],
      [
        'an OR key between same-value keys',
        { _: '1', 'alpha | beta': '2', 'alpha & gamma': '1', beta: '3' },
      ],
      [
        'negated atoms',
        { _: '1', '!alpha': '2', 'alpha & beta': '2', beta: '1' },
      ],
      [
        'negated compound',
        { _: '1', '!(alpha & beta)': '2', gamma: '1', 'alpha & gamma': '3' },
      ],
      [
        'XOR',
        { _: '1', 'alpha ^ beta': '2', 'alpha & gamma': '3', gamma: '2' },
      ],
      [
        '`&` binds tighter than `|`: `alpha & beta | gamma`',
        { _: '1', 'alpha & beta | gamma': '2', beta: '1' },
      ],
      [
        '`&` binds tighter than `|`: `alpha | beta & gamma`',
        { _: '1', 'alpha | beta & gamma': '2', beta: '1' },
      ],
      [
        '`!` binds tightest: `!alpha | beta`',
        { _: '1', '!alpha | beta': '2', 'alpha & gamma': '3' },
      ],
      [
        'value modifiers that exclude each other',
        { _: '1', 'theme=dark': '2', 'theme=light & alpha': '3', theme: '1' },
      ],
      [
        'a boolean modifier over its own values',
        { _: '1', theme: '2', 'theme=dark': '1', 'theme=dark & alpha': '2' },
      ],
      [
        'an attribute without a value, and one with an empty value',
        { _: '1', theme: '2', 'theme=""': '3', 'theme & !theme=""': '4' },
      ],
      [
        'the beginning and the end of a value',
        { _: '1', 'theme^=d & theme$=k': '2', 'theme*=igh & theme$=t': '3' },
      ],
      [
        'a part of a value without one of the values',
        { _: '1', 'theme$=t & !theme=light': '2', 'theme^=d & !theme=x': '3' },
      ],
      [
        'a value without a part of it',
        {
          _: '1',
          'theme=dark & !theme^=d': '2',
          'theme=light & !theme^=d': '3',
        },
      ],
      [
        'the reported shape with @root',
        {
          _: '1',
          alpha: '2',
          '@root(night) & beta': '3',
          '@root(night)': '1',
        },
      ],
      [
        'the reported shape with @parent',
        {
          _: '1',
          alpha: '2',
          '@parent(open) & beta': '3',
          '@parent(open)': '1',
        },
      ],
      [
        '@root and @parent against element modifiers',
        {
          _: '1',
          '@root(night)': '2',
          '@parent(open) & alpha': '3',
          alpha: '1',
          '@root(night) & beta': '4',
        },
      ],
      [
        'the reported shape with @supports',
        {
          _: '1',
          '@media(w > 1px) & alpha': '2',
          beta: '3',
          '@supports(display: grid)': '1',
        },
      ],
      [
        'at-rules that never match',
        {
          _: '1',
          alpha: '2',
          '@media(w > 99999px) & beta': '3',
          '@supports(display: frobnicate)': '4',
          '!@supports(display: frobnicate) & gamma': '1',
        },
      ],
      [
        'no default: the same shape',
        { alpha: '1', 'alpha & beta': '2', gamma: '3', beta: '1' },
      ],
      [
        'no default: a later key equal to an earlier one',
        { alpha: '1', beta: '2', 'alpha & gamma': '3', gamma: '1' },
      ],
      [
        'the `__` floor under the same shape',
        { __: '5', alpha: '1', 'alpha & beta': '2', beta: '1' },
      ],
      [
        'the `__` floor with every state equal to the default',
        { __: '5', _: '1', alpha: '1', 'alpha & beta': '1' },
      ],
      [
        'states with no value leave the property unset',
        { _: '1', alpha: false, 'alpha & beta': '2', beta: false },
      ],
      [
        'states with no value let the `__` floor through',
        { __: '5', _: '1', alpha: false, 'beta & alpha': '2' },
      ],
      [
        'null is no such state',
        { __: '5', _: '1', alpha: '3', beta: null, 'alpha & beta': null },
      ],
      [
        'null in the place of the default',
        { _: null, alpha: '3', 'alpha & beta': null },
      ],
      [
        'a misplaced default still sits below every key',
        { alpha: '2', _: '1', 'alpha & beta': '3', beta: '1' },
      ],
      // Same-value keys that merge into a condition that always holds: the
      // merged entry must still block everything below it, the default
      // included, instead of being treated as a second default.
      [
        'a modifier and its negation with one value',
        { _: '1', alpha: '2', '!alpha': '2', beta: '3' },
      ],
      [
        'a modifier and its negation with one value, authored last',
        { _: '1', beta: '3', alpha: '2', '!alpha': '2' },
      ],
      [
        'a value modifier and its negation with one value',
        { _: '1', 'theme=dark': '2', '!theme=dark': '2', beta: '3' },
      ],
      [
        'a media query and its negation with one value',
        {
          _: '1',
          '@media(w > 1px)': '2',
          '!@media(w > 1px)': '2',
          alpha: '3',
        },
      ],
      [
        'a key that always holds',
        { _: '1', alpha: '3', 'alpha | !alpha': '2', beta: '3' },
      ],
      [
        'same-value keys do not merge across keys that together always hold',
        { _: '1', alpha: '2', beta: '3', '!beta': '3', gamma: '2' },
      ],
      [
        'keys that together always hold, without a default',
        { alpha: '2', '!alpha & beta': '2', '!alpha & !beta': '2', gamma: '3' },
      ],
      [
        ':has() against element modifiers',
        {
          _: '1',
          alpha: '2',
          ':has(> [data-inner]) & beta': '3',
          ':has(> [data-inner])': '1',
        },
      ],
      [
        'overlapping media ranges',
        {
          _: '1',
          '@media(w < 99999px) & alpha': '2',
          '@media(1px < w < 99999px)': '3',
          '@media(w > 1px) & beta': '1',
          '@media(w < 1px)': '4',
        },
      ],
      // 150em is wider than 200px, though 150 < 200.
      [
        'media ranges in different units',
        {
          _: '1',
          '@media(w < 150em)': '2',
          '@media(w > 200px) & @media(w > 150em)': '3',
          '@media(w > 200px) & alpha': '4',
        },
      ],
      // Enough independent ORs that the default's selector keeps some of them
      // as `:is()` groups instead of multiplying them out.
      [
        'more OR combinations than one selector lists',
        {
          _: '1',
          '(alpha ^ beta) & (gamma | d)': '2',
          '(theme=dark ^ :has(> [data-inner])) & (gamma | alpha)': '3',
          '(alpha ^ d) & (theme=light | beta)': '4',
        },
      ],
      [
        'many OR combinations beside an at-rule',
        {
          _: '1',
          'alpha ^ beta': '2',
          'gamma ^ d': '3',
          'theme=dark ^ :has(> [data-inner])': '4',
          '@media(w > 1px) & (alpha ^ d)': '1',
        },
      ],
      [
        'many OR combinations with an at-rule inside one',
        {
          _: '1',
          '(alpha ^ beta) & (gamma | @media(w > 99999px))': '2',
          '(theme=dark ^ :has(> [data-inner])) & (gamma | alpha)': '3',
          '(alpha ^ d) & (theme=light | beta)': '4',
        },
      ],
      [
        'many OR combinations with states of other elements',
        {
          _: '1',
          '(alpha ^ beta) & (gamma | @parent(open))': '2',
          '(theme=dark ^ :has(> [data-inner])) & (gamma | alpha)': '3',
          '(alpha ^ d) & (theme=light | @root(night))': '4',
        },
      ],
      [
        'a key with `@starting` and its negation',
        { _: '2', '(alpha | @starting) & (beta | !@starting)': '3' },
      ],
    ];

    // Keys in a sub-element's map read the root's states; `@own()` reads the
    // sub-element's own.
    const SUB_ELEMENT_CASES: [name: string, map: OracleMap][] = [
      [
        'the reported shape with @own',
        {
          _: '1',
          alpha: '2',
          '@own(epsilon) & beta': '3',
          '@own(epsilon)': '1',
        },
      ],
      [
        'root and own states interleaved',
        {
          _: '1',
          '@own(epsilon)': '2',
          'alpha & @own(epsilon)': '3',
          alpha: '2',
          '!@own(epsilon) & beta': '1',
        },
      ],
    ];

    it.each(CASES)('%s', (_name, map) => {
      expect(checkPriority([map], { path: 'pipeline' })).toEqual([]);
      expect(checkPriority([map], { path: 'runtime' })).toEqual([]);
      expect(
        checkPriority([map], { path: 'pipeline', subElement: true }),
      ).toEqual([]);
    });

    it.each(SUB_ELEMENT_CASES)('sub-element: %s', (_name, map) => {
      expect(
        checkPriority([map], { path: 'pipeline', subElement: true }),
      ).toEqual([]);
      expect(
        checkPriority([map], { path: 'runtime', subElement: true }),
      ).toEqual([]);
    });
  });

  describe('a map beside another style of its handler', () => {
    const CASES: [name: string, ...styles: SiblingStyles][] = [
      // The reported bug: the plain value applied only inside `alpha`.
      ['a plain value beside a map without a default', '1', { alpha: '2' }],
      ['a map without a default beside a plain value', { '!alpha': '2' }, '1'],
      ['two maps without a default', { alpha: '1' }, { beta: '2' }],
      [
        'two maps without a default over the same state',
        { alpha: '1', 'alpha & beta': '3' },
        { alpha: '2', gamma: '1' },
      ],
      [
        'a default on one side only',
        { _: '1', alpha: '2' },
        { 'beta | gamma': '3' },
      ],
      [
        'a floor beside a map without a default',
        { __: '1', alpha: '2' },
        { beta: '3' },
      ],
      // Issue #560: the rule with the floor's value under `beta` was written
      // after the `alpha & beta` one.
      [
        'a floor beside a map with a default',
        { __: '1', alpha: '3' },
        { _: '2', beta: '3' },
      ],
      [
        'a floor beside a map with several keys',
        { __: '1', alpha: '2', 'alpha & gamma': '3' },
        { beta: '1', gamma: '2', 'beta & gamma': '3' },
      ],
      // A state with no value leaves its style to the floor: no rule may
      // reset it there.
      [
        'a state with no value over a floor',
        { __: '2', alpha: false },
        { _: '1', alpha: '2' },
      ],
      [
        'a state with no value over a floor, beside a plain value',
        { __: '2', alpha: false },
        '1',
      ],
      [
        'a state with no value over a floor, beside a map without a default',
        { __: '2', alpha: false, 'alpha & beta': '3' },
        { beta: '1', gamma: '3' },
      ],
      // With `alpha` and `beta`, the first style's state gives the same rule
      // under the second style's floor and under its `alpha`. Only one is
      // kept, and it must be the one after the first style's floor.
      [
        'a rule that repeats under a floor',
        { __: '2', gamma: '3', 'alpha & beta': '3', 'd & gamma': '1' },
        { __: '1', alpha: '1', gamma: '1' },
      ],
      // Issue #561: two rules share the `alpha & !beta` selector, and a rule
      // with the first style's floor sits between them. Merged at the first
      // one's place, the second would lose to that floor.
      [
        'a floor on both maps',
        { __: '1', alpha: '3' },
        { __: '5', alpha: '4', beta: '2' },
      ],
      [
        'a floor and a default on both maps',
        { __: '1', _: '2', alpha: '3', gamma: false, 'd & beta': '3' },
        { __: '3', d: false, alpha: '1' },
      ],
      [
        'keys that cover every state',
        { alpha: '1', '!alpha': '2' },
        { beta: '3' },
      ],
      [
        'a compound of an at-rule and a selector state',
        '1',
        { '@supports(display: grid) & :has(> [data-inner])': '2' },
      ],
      [
        'an OR across an at-rule and a modifier',
        { '@media(w < 1px) | alpha': '1' },
        { '@root(night)': '2', '@parent(open) & beta': '3' },
      ],
      [
        'a state with no value in a map without a default',
        '1',
        { alpha: false, beta: '2' },
      ],
      ['null in a map without a default', '1', { alpha: null, beta: '2' }],
    ];

    it.each(CASES)('%s', (_name, min, max) => {
      expect(checkSiblings([[min, max]], 'pipeline')).toEqual([]);
      expect(checkSiblings([[min, max]], 'runtime')).toEqual([]);
    });
  });

  describe('a style query of a property that has its initial value', () => {
    // `style(--level)` is false for `0`, and `style(--level: 0)` is true.
    it.each([
      [{ _: '1', '@($level=0)': '2', '@($level)': '3' }, '2', '3'],
      [{ _: '1', '@($level)': '3', '@($level=0)': '2' }, '2', '3'],
      [{ _: '1', '!@($level) & !@($level=0)': '2' }, '1', '1'],
    ])('%j', (map, atInitial, elsewhere) => {
      const container = document.createElement('div');
      const element = document.createElement('div');
      const sheet = document.createElement('style');

      element.className = 'level';
      sheet.textContent = [
        '@property --level { syntax: "<integer>"; inherits: true; initial-value: 0 }',
        formatRules(renderStyles({ order: map } as Styles).rules, 'level'),
      ].join('\n');
      container.append(element);
      document.head.append(sheet);
      document.body.append(container);

      try {
        expect(getComputedStyle(element).order).toBe(atInitial);
        container.style.setProperty('--level', '1');
        expect(getComputedStyle(element).order).toBe(elsewhere);
      } finally {
        container.remove();
        sheet.remove();
      }
    });
  });

  describe('a state whose selector another handler used first', () => {
    // Issue #561: the height handler emits a `:not([data-compact])` rule
    // before the width floor. Merged into it, the width's own
    // `:not([data-compact])` rule would come before the floor and lose.
    const styles: Styles = {
      height: '10x',
      minHeight: { _: false, compact: '5x' },
      width: { __: '1x', '!compact': '2x' },
    };

    it.each(['pipeline', 'runtime'] as const)(
      'stays after its floor (%s)',
      (path) => {
        const element = document.createElement('div');
        const sheet = document.createElement('style');

        if (path === 'pipeline') {
          element.className = 'layered561';
          sheet.textContent = formatRules(
            renderStyles(styles).rules,
            element.className,
          );
        } else {
          element.className = computeStyles(styles).className;
        }

        document.head.append(sheet);
        document.body.append(element);

        try {
          expect(getComputedStyle(element).width).toBe('16px');
          element.setAttribute('data-compact', '');
          expect(getComputedStyle(element).width).toBe('8px');
        } finally {
          element.remove();
          sheet.remove();
        }
      },
    );
  });
});

/**
 * The server and the client have to agree about `@keyframes`: the same
 * definition must get the same name and the same class on both sides, or
 * hydration finds a class or an attribute the server never emitted. So must
 * `@counter-style`.
 */
import { computeStyles } from '../compute-styles';
import { resetConfig } from '../config';
import { destroy, getCSSText, getRawCSSText } from '../injector';
import { emitCounterStyle } from '../style-functions/counter-style';
import { emitFunction } from '../style-functions/function';
import { emitKeyframes } from '../style-functions/keyframes';
import { emitRawCSS } from '../style-functions/raw-css';
import { disableDevWarnings, enableDevWarnings } from '../test/dev-env';
import { resetStyleWarnings } from '../utils/warnings';

import { ServerStyleCollector } from './collector';
import { registerSSRCollectorGetterGlobal } from './ssr-collector-ref';

const FADE = {
  animation: 'fade 1s',
  '@keyframes': { fade: { from: { opacity: 0 }, to: { opacity: 1 } } },
} as never;

const OTHER_FADE = {
  animation: 'fade 1s',
  '@keyframes': { fade: { from: { opacity: 1 }, to: { opacity: 0 } } },
} as never;

function serverRender(styles: never[]) {
  const collector = new ServerStyleCollector();
  registerSSRCollectorGetterGlobal(() => collector);
  try {
    const classNames = styles.map((s) => computeStyles(s).className);
    return { classNames, css: collector.getCSS() };
  } finally {
    registerSSRCollectorGetterGlobal(null as never);
  }
}

describe('SSR/client parity for local keyframes', () => {
  afterEach(() => {
    destroy();
    resetConfig();
  });

  it('gives one definition the same name and class on both sides', () => {
    const server = serverRender([FADE]);
    const client = computeStyles(FADE);

    expect(client.className).toBe(server.classNames[0]);

    const [serverName] = [...server.css.matchAll(/@keyframes\s+([\w-]+)/g)].map(
      (m) => m[1],
    );
    expect(serverName).toMatch(/^fade-[a-z0-9]+$/);
    expect(server.css).toContain(serverName);
  });

  it('animates a camelCase name under its resolved name', () => {
    const { css } = serverRender([
      {
        animation: 'fadeIn 1s',
        '@keyframes': { fadeIn: { from: { opacity: 0 }, to: { opacity: 1 } } },
      } as never,
    ]);

    const name = /@keyframes\s+(fadeIn-[a-z0-9]+)/.exec(css)?.[1];
    expect(name).toBeDefined();
    expect(css).toContain(`animation: ${name} 1s;`);
  });

  it('finds the name after a timing function with commas', () => {
    const { css } = serverRender([
      {
        animation: '1s steps(4, end) spin',
        '@keyframes': {
          spin: { from: { rotate: '0deg' }, to: { rotate: '360deg' } },
        },
      } as never,
    ]);

    const name = /@keyframes\s+(spin-[a-z0-9]+)/.exec(css)?.[1];
    expect(name).toBeDefined();
    expect(css).toContain(`animation: 1s steps(4, end) ${name};`);
  });

  it('keeps two different definitions apart on both sides', () => {
    const server = serverRender([FADE, OTHER_FADE]);

    // Two rules, not one deduplicated by the authored name.
    const serverNames = [...server.css.matchAll(/@keyframes\s+([\w-]+)/g)].map(
      (m) => m[1],
    );
    expect(new Set(serverNames).size).toBe(2);
    expect(server.classNames[0]).not.toBe(server.classNames[1]);

    // And the client reaches the same two classes, in the same order.
    const first = computeStyles(FADE).className;
    const second = computeStyles(OTHER_FADE).className;

    expect([first, second]).toEqual(server.classNames);
  });

  it('leaves out a step that is a CSS string on both sides', () => {
    const styles = {
      animation: 'show 1s',
      // eslint-disable-next-line tasty/valid-styles-structure -- the ignored step is the input under test
      '@keyframes': { show: { from: 'opacity: 0', to: { opacity: 1 } } },
    } as never;

    const { css } = serverRender([styles]);
    expect(css).toMatch(/@keyframes show-\w+ \{ to \{ opacity: 1 \} \}/);

    computeStyles(styles);
    expect(getCSSText()).toMatch(
      /@keyframes show-\w+ \{\s*(?:to|100%) \{ opacity: 1;? \}\s*\}/,
    );
  });
});

describe('SSR/client parity for the style functions', () => {
  afterEach(() => {
    destroy();
    resetConfig();
  });

  const steps = { from: { opacity: 0 }, to: { opacity: 1 } };
  const dash = { system: 'cyclic', symbols: '"-"' };

  const names = (css: string) =>
    [...css.matchAll(/@(?:keyframes|counter-style)\s+([\w-]+)/g)]
      .map((m) => m[1])
      .sort();

  it('gives a rule the same name on both sides, whatever came before it', () => {
    const calls = [
      () => emitKeyframes(steps, { name: 'fade' }),
      () => emitKeyframes(steps, { name: 'show' }),
      () => emitKeyframes(steps),
      () => emitKeyframes({ from: { opacity: 1 } }),
      () => emitCounterStyle(dash, { name: 'dash' }),
      () => emitCounterStyle(dash),
      () => emitCounterStyle({ system: 'cyclic', symbols: '"+"' }),
    ];

    const collector = new ServerStyleCollector();
    registerSSRCollectorGetterGlobal(() => collector);
    let server: string[];
    try {
      server = calls.map((call) => call());
    } finally {
      registerSSRCollectorGetterGlobal(null as never);
    }

    const client = calls
      .toReversed()
      .map((call) => call())
      .reverse();

    expect(client).toEqual(server);
    expect(new Set(server).size).toBe(calls.length);
    expect(server).toEqual(expect.arrayContaining(['fade', 'show', 'dash']));
    // Each name has a rule.
    expect(names(collector.getCSS())).toEqual([...server].sort());
    expect(names(getCSSText())).toEqual([...server].sort());
  });

  describe('two rules with one name', () => {
    beforeEach(() => {
      resetStyleWarnings();
      enableDevWarnings();
    });

    afterEach(() => {
      disableDevWarnings();
      vi.restoreAllMocks();
    });

    /** The calls on the server, then on the page: the CSS and the warnings. */
    function onBothSides(calls: (() => void)[]) {
      const warn = vi.spyOn(console, 'warn').mockReturnValue();
      const warnings = () => {
        resetStyleWarnings();
        return warn.mock.calls.splice(0).map(([message]) => message as string);
      };

      const collector = new ServerStyleCollector();
      registerSSRCollectorGetterGlobal(() => collector);
      try {
        for (const call of calls) call();
      } finally {
        registerSSRCollectorGetterGlobal(null as never);
      }
      const server = { css: collector.getCSS(), warnings: warnings() };

      for (const call of calls) call();
      return { server, client: { css: getCSSText(), warnings: warnings() } };
    }

    const dot = { system: 'cyclic', symbols: '"."' };
    const localFunction = (result: string) => ({
      padding: '$$size(1px)',
      '@function': { $$size: { args: ['$value'], result } },
    });

    it('the last @keyframes', () => {
      const { server, client } = onBothSides([
        () => emitKeyframes({ to: { opacity: 0.1 } }, { name: 'pulse' }),
        () => emitKeyframes({ to: { opacity: 0.2 } }, { name: 'pulse' }),
      ]);

      for (const { css } of [server, client]) {
        expect(names(css)).toEqual(['pulse']);
        expect(css).toContain('opacity: 0.2');
      }
      expect(server.warnings).toEqual([
        expect.stringContaining('two different "@keyframes pulse" rules'),
      ]);
      // On a page, a component can change its steps.
      expect(client.warnings).toEqual([]);
    });

    const pulseWith = (opacity: number, deps: unknown[]) => () =>
      emitKeyframes(() => ({ to: { opacity } }), deps, { name: 'pulse' });

    it.each<[string, (() => void)[], number, number]>([
      ['equal deps', [pulseWith(0.1, []), pulseWith(0.2, [])], 0.1, 0],
      ['other deps', [pulseWith(0.1, [1]), pulseWith(0.2, [2])], 0.2, 1],
      [
        'the deps of the last factory that ran',
        [pulseWith(0.1, [1]), pulseWith(0.1, [2]), pulseWith(0.3, [2])],
        0.1,
        0,
      ],
      [
        'equal deps around other steps',
        [
          pulseWith(0.1, []),
          () => emitKeyframes({ to: { opacity: 0.2 } }, { name: 'pulse' }),
          pulseWith(0.3, []),
        ],
        0.2,
        1,
      ],
    ])('the @keyframes of a factory with %s', (_, calls, opacity, warnings) => {
      const { server, client } = onBothSides(calls);

      for (const { css } of [server, client]) {
        expect(names(css)).toEqual(['pulse']);
        expect(css).toContain(`opacity: ${opacity}`);
      }
      expect(server.warnings).toHaveLength(warnings);
    });

    it.each<[string, unknown[][], string[]]>([
      ['equal deps', [[1], [1]], ['top: 0']],
      ['other deps', [[1], [2]], ['top: 1px']],
      ['the deps of the last factory that ran', [[1], [2], [2]], ['top: 1px']],
    ])('the CSS of useRawCSS() with %s', (_, allDeps, expected) => {
      const { server } = onBothSides(
        allDeps.map(
          (deps, i) => () =>
            emitRawCSS(() => `.raw { top: ${i ? `${i}px` : 0}; }`, deps, {
              id: 'raw',
            }),
        ),
      );

      // `getCSSText()` leaves raw CSS out.
      for (const css of [server.css, getRawCSSText()]) {
        expect(css.match(/top: \w+/g)).toEqual(expected);
      }
    });

    it.each<[string, (() => void)[], string]>([
      [
        '@counter-style of useCounterStyle()',
        [dash, dash, dot].map(
          (style) => () => void emitCounterStyle(style, { name: 'mark' }),
        ),
        'symbols: "-"',
      ],
      [
        '@counter-style of a style',
        [dash, dash, dot].map(
          (style) => () =>
            void computeStyles({
              listStyle: 'mark',
              '@counter-style': { mark: style },
            }),
        ),
        'symbols: "-"',
      ],
      [
        '@function of useFunction()',
        ['$value', '$value', '(2 * $value)'].map(
          (result) => () =>
            emitFunction('$$size', { args: ['$value'], result }),
        ),
        'result: var(--value)',
      ],
      [
        '@function of a style',
        ['$value', '$value', '(2 * $value)'].map(
          (result) => () => void computeStyles(localFunction(result)),
        ),
        'result: var(--value)',
      ],
    ])('the first %s', (title, calls, first) => {
      const { server, client } = onBothSides(calls);
      const [atRule] = title.split(' ');

      for (const { css, warnings } of [server, client]) {
        expect(css.split(atRule)).toHaveLength(2);
        expect(css).toContain(first);
        expect(warnings).toEqual([
          expect.stringContaining(`two different "${atRule} `),
        ]);
      }
    });
  });
});

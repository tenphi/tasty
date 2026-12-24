/**
 * The server and the client have to agree about `@keyframes`: the same
 * definition must get the same name and the same class on both sides, or
 * hydration finds a class or an attribute the server never emitted. So must
 * `@counter-style`.
 */
import { computeStyles } from '../compute-styles';
import { resetConfig } from '../config';
import { destroy, getCSSText } from '../injector';
import { emitCounterStyle } from '../style-functions/counter-style';
import { emitKeyframes } from '../style-functions/keyframes';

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
});

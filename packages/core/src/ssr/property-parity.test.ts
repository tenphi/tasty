/**
 * A page has one definition of a custom property, whichever side writes it:
 * the one of `configure()` or of Tasty itself, and without one the first that
 * renders. The type that a value shows is in a cascade layer, so both win over
 * it in any order. These tests read the initial value that the page ends up with.
 */
import { computeStyles } from '../compute-styles';
import { configure, resetConfig } from '../config';
import {
  cleanup,
  createInjector,
  destroy,
  getCSSText,
  isPropertyDefined,
  property,
} from '../injector';
import { SheetManager } from '../injector/sheet-manager';
import type { PropertyDefinition } from '../injector/types';
import { createPropertyGraph } from '../properties/infer-types';
import { createRSCCache, rscAtRules } from '../rsc-cache';
import { emitKeyframes } from '../style-functions/keyframes';
import { emitProperty } from '../style-functions/property';
import { emitRawCSS } from '../style-functions/raw-css';
import type { Styles } from '../styles/types';
import { angle, atRuleCases, atRulesIn } from '../test/at-rule-cases';
import type { Render } from '../test/at-rule-cases';
import { disableDevWarnings, enableDevWarnings } from '../test/dev-env';
import { resetStyleWarnings } from '../utils/warnings';

import { ServerStyleCollector } from './collector';
import { hydrateTastyClasses } from './hydrate';
import { registerSSRCollectorGetterGlobal } from './ssr-collector-ref';

const style =
  (styles: Styles): Render =>
  () =>
    computeStyles(styles);

const define = (token: string, definition: PropertyDefinition): Render =>
  style({ '@property': { [token]: definition }, opacity: 0.5 });

const other = style({ order: 1 });

/** What the browser doesn't write when the server did. */
const SERVER_RULES =
  /@(?:property|font-face|counter-style|function|keyframes)[^{]*/;

/** The values in the `@property` rules for a name, in the order of the rules. */
function valuesIn(css: string, name: string): string[] {
  const rules = css.matchAll(
    new RegExp(`@property ${name} \\{[^}]*initial-value: ([^;}]*)`, 'g'),
  );
  return [...rules].map((match) => match[1].trim());
}

/** The same without the types, which are in a layer. */
const definitionsIn = (css: string, name: string) =>
  valuesIn(
    css.replaceAll(/@layer [\w.]+ \{\s*@property [^{}]*\{[^{}]*\}/g, ''),
    name,
  );

/** The value that a property has where nothing sets it. */
function valueOnPage(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name);
}

function serverRender(renders: Render[], collector: ServerStyleCollector) {
  registerSSRCollectorGetterGlobal(() => collector);
  try {
    for (const render of renders) render();
  } finally {
    registerSSRCollectorGetterGlobal(null as never);
  }
  return collector.flushCSS();
}

/** Puts a part of a server response on the page. */
function receive(css: string, collector: ServerStyleCollector): void {
  const tag = document.createElement('style');
  tag.setAttribute('data-tastyle-ssr', '');
  tag.textContent = css;
  document.head.append(tag);
  (window.__TASTY__ ??= []).push(...collector.getRenderedClassNames());
}

function reset(): void {
  destroy();
  resetConfig();
  delete window.__TASTY__;
  for (const tag of document.querySelectorAll(
    '[data-tastyle-ssr], [data-precedence]',
  )) {
    tag.remove();
  }
}

beforeEach(reset);

afterEach(() => {
  reset();
  disableDevWarnings();
  vi.restoreAllMocks();
});

interface Case {
  title: string;
  configured?: Record<string, PropertyDefinition>;
  renders: Render[];
  name: string;
  value: string;
}

const configured = { $rot: angle('45deg') };

const cases: Case[] = [
  {
    title: 'configured, and a style defines it first',
    configured,
    renders: [define('$rot', angle('10deg')), other],
    name: '--rot',
    value: '45deg',
  },
  {
    title: 'configured, and a later style defines it',
    configured,
    renders: [other, define('$rot', angle('10deg'))],
    name: '--rot',
    value: '45deg',
  },
  {
    title: 'configured, and useProperty() defines it first',
    configured,
    renders: [() => emitProperty('$rot', angle('10deg')), other],
    name: '--rot',
    value: '45deg',
  },
  {
    title: 'configured, and useProperty() defines it later',
    configured,
    renders: [other, () => emitProperty('$rot', angle('10deg'))],
    name: '--rot',
    value: '45deg',
  },
  {
    title: 'configured, and keyframes set it first',
    configured,
    renders: [
      () => emitKeyframes({ from: { $rot: '0deg' }, to: { $rot: '1turn' } }),
      other,
    ],
    name: '--rot',
    value: '45deg',
  },
  {
    title: 'configured by its color token, and defined by its other token',
    configured: { '#rot': { initialValue: 'rgb(1 2 3)' } },
    renders: [
      define('$rot-color', { syntax: '<color>', initialValue: 'rgb(3 2 1)' }),
      other,
    ],
    name: '--rot-color',
    value: 'rgb(1, 2, 3)',
  },
  {
    title: 'a default of Tasty',
    renders: [
      define('$gap', { syntax: '<length>', initialValue: '1px' }),
      other,
    ],
    name: '--gap',
    value: '8px',
  },
  {
    title: 'a default of Tasty that is configured by its other token',
    configured: {
      '$border-color': { syntax: '<color>', initialValue: 'rgb(1 2 3)' },
    },
    renders: [other],
    name: '--border-color',
    value: 'rgb(1, 2, 3)',
  },
  {
    title: 'defined by two styles',
    renders: [define('$rot', angle('10deg')), define('$rot', angle('20deg'))],
    name: '--rot',
    value: '10deg',
  },
  {
    title: 'defined by a style after useProperty()',
    renders: [
      () => emitProperty('$rot', angle('10deg')),
      define('$rot', angle('20deg')),
    ],
    name: '--rot',
    value: '10deg',
  },
  {
    title: 'inferred by a style, and a later one defines it',
    renders: [style({ $rot: '30deg' }), define('$rot', angle('10deg'))],
    name: '--rot',
    value: '10deg',
  },
  {
    title: 'inferred by a style, and two later ones define it',
    renders: [
      style({ $rot: '30deg' }),
      define('$rot', angle('10deg')),
      define('$rot', angle('20deg')),
    ],
    name: '--rot',
    value: '10deg',
  },
  {
    title: 'defined by a style, and a later one infers it',
    renders: [define('$rot', angle('10deg')), style({ $rot: '30deg' })],
    name: '--rot',
    value: '10deg',
  },
];

describe.each(cases)(
  'the definition of a property: $title',
  ({ configured, renders, name, value }) => {
    beforeEach(() => {
      if (configured) configure({ properties: configured });
    });

    it('in the browser', () => {
      for (const render of renders) render();

      expect(definitionsIn(getCSSText(), name)).toHaveLength(1);
      expect(valueOnPage(name)).toBe(value);
    });

    it('on the server, and after hydration', () => {
      const collector = new ServerStyleCollector();
      const css = serverRender(renders, collector);
      expect(definitionsIn(css, name)).toHaveLength(1);

      receive(css, collector);
      expect(valueOnPage(name)).toBe(value);

      for (const render of renders) render();
      expect(valueOnPage(name)).toBe(value);
    });
  },
);

describe.each(atRuleCases)(
  'the at-rules of the page: $title',
  ({ config, renders, rules, browserOnly = rules }) => {
    const defaults = new Set<string>();

    beforeEach(() => {
      const collector = new ServerStyleCollector();
      collector.collectInternals();
      for (const { css } of collector.getArtifacts()) defaults.add(css);

      if (config) configure(config);
    });

    it('in the browser', () => {
      for (const render of renders) render();

      expect(atRulesIn(getCSSText(), defaults)).toEqual(
        atRulesIn(browserOnly.join('\n')),
      );
    });

    it('in the browser, with batched writes', () => {
      configure({ ...config, batchInjection: 'always' });
      for (const render of renders) render();

      expect(atRulesIn(getCSSText(), defaults)).toEqual(
        atRulesIn(browserOnly.join('\n')),
      );
    });

    it('on the server, and after hydration', () => {
      const collector = new ServerStyleCollector();
      const css = serverRender(renders, collector);
      expect(atRulesIn(css, defaults)).toEqual(atRulesIn(rules.join('\n')));

      receive(css, collector);
      for (const render of renders) render();
      expect(getCSSText()).not.toMatch(SERVER_RULES);
    });

    it('after hydration of a page that streams', () => {
      const collector = new ServerStyleCollector();
      for (const render of renders) {
        receive(serverRender([render], collector), collector);
      }

      for (const render of renders) render();
      expect(getCSSText()).not.toMatch(SERVER_RULES);
    });

    it('after hydration, with batched writes', () => {
      configure({ ...config, batchInjection: 'always' });
      const collector = new ServerStyleCollector();
      receive(serverRender(renders, collector), collector);

      for (const render of renders) render();
      expect(getCSSText()).not.toMatch(SERVER_RULES);
    });
  },
);

it('configure() replaces what property() defined before it', () => {
  property('$rot', angle('10deg'));
  configure({ properties: configured });
  other();

  expect(valueOnPage('--rot')).toBe('45deg');
});

it('property() does not lock the configuration', () => {
  property('$gap', { syntax: '<length>', initialValue: '1px' });
  configure({ properties: configured });
  define('$rot', angle('10deg'))();

  expect(valueOnPage('--gap')).toBe('8px');
  expect(valueOnPage('--rot')).toBe('45deg');
});

it('hydration keeps the definition of a page that streams', () => {
  const collector = new ServerStyleCollector();
  const late = [style({ $rot: '30deg' }), define('$rot', angle('10deg'))];

  receive(serverRender([other], collector), collector);
  other();
  receive(serverRender(late, collector), collector);
  for (const render of late) render();

  expect(valueOnPage('--rot')).toBe('10deg');
});

it('a definition wins over an inferred type that streaming has sent', () => {
  const collector = new ServerStyleCollector();
  const renders = [style({ $rot: '30deg' }), define('$rot', angle('10deg'))];

  for (const render of renders) {
    receive(serverRender([render], collector), collector);
  }
  expect(valueOnPage('--rot')).toBe('10deg');

  for (const render of renders) render();
  expect(valueOnPage('--rot')).toBe('10deg');
});

it('a definition that only the browser renders wins over an inferred type', () => {
  configure({ tokens: { $rot: '30deg' } });
  const collector = new ServerStyleCollector();
  receive(serverRender([other], collector), collector);
  other();
  define('$rot', angle('10deg'))();
  define('$rot', angle('20deg'))();

  expect(valuesIn(getCSSText(), '--rot')).toEqual(['10deg']);
  // The definition says that it doesn't inherit the token of the root.
  const { body } = document;
  expect(getComputedStyle(body).getPropertyValue('--rot')).toBe('10deg');
});

it('a definition wins over a later type that knows nothing of it', () => {
  define('$rot', angle('10deg'))();
  const injector = createInjector();
  injector.injectGlobal([{ selector: 'p', declarations: '--rot: 30deg;' }]);

  expect(valuesIn(injector.getCSSText(), '--rot')).toEqual(['0deg']);
  expect(valueOnPage('--rot')).toBe('10deg');
});

it('hydration keeps the first of two definitions', () => {
  const collector = new ServerStyleCollector();
  receive(serverRender([define('$rot', angle('10deg'))], collector), collector);
  define('$rot', angle('20deg'))();

  expect(valueOnPage('--rot')).toBe('10deg');
});

it('hydration keeps a definition that only the server rendered', () => {
  const collector = new ServerStyleCollector();
  receive(serverRender([define('$rot', angle('10deg'))], collector), collector);
  // Tasty would infer `0deg` for it.
  style({ $rot: '30deg' })();

  expect(valueOnPage('--rot')).toBe('10deg');
});

it('hydration keeps the definition of a page with an @import', () => {
  const collector = new ServerStyleCollector();
  const renders = [
    () => emitRawCSS('@layer a, b; @import url("data:text/css,"); p {}'),
    define('$rot', angle('10deg')),
    style({ $size: '4px' }),
  ];
  receive(serverRender(renders, collector), collector);
  define('$rot', angle('20deg'))();
  style({ $size: '5px' })();

  expect(valueOnPage('--rot')).toBe('10deg');
  expect(getCSSText()).not.toContain('@property');
});

it('isPropertyDefined() knows what only the server rendered', () => {
  const collector = new ServerStyleCollector();
  const renders = [define('$turn', angle('90deg')), style({ $size: '4px' })];
  receive(serverRender(renders, collector), collector);

  expect(isPropertyDefined('$turn')).toBe(true);
  expect(isPropertyDefined('$size')).toBe(true);
  expect(isPropertyDefined('$other')).toBe(false);
});

it('hydration keeps the definition of an extracted stylesheet', async () => {
  const renders = [style({ $rot: '30deg' }), define('$rot', angle('10deg'))];
  const collector = new ServerStyleCollector();
  const css = serverRender(renders, collector);
  const href = URL.createObjectURL(new Blob([css], { type: 'text/css' }));

  receive('', collector);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.setAttribute('data-tastyle-ssr', '');
  await new Promise((resolve) => {
    link.onload = resolve;
    link.href = href;
    document.head.append(link);
  });
  for (const render of renders) render();

  expect(valueOnPage('--rot')).toBe('10deg');
  URL.revokeObjectURL(href);
});

describe('a reference to a token that depends on the element', () => {
  const text = 'light-dark(black, white)';
  const setText = style({ '#text': text });
  const setLabel = style({ '#label': '#text' });

  /** The syntax of each `@property` rule for a name. */
  const syntaxesIn = (css: string, name: string) =>
    [...css.matchAll(new RegExp(`@property ${name} \\{ syntax: "(.*?)"`, 'g'))]
      .map((match) => match[1])
      .join();

  it('loses the type that streaming has sent', () => {
    const collector = new ServerStyleCollector();

    expect(
      syntaxesIn(serverRender([setLabel], collector), '--label-color'),
    ).toBe('<color>');
    expect(
      syntaxesIn(serverRender([setText], collector), '--label-color'),
    ).toBe('*');
    expect(
      syntaxesIn(serverRender([setText, setLabel], collector), '--label-color'),
    ).toBe('');
  });

  it('has no type in the browser when the server wrote the token', () => {
    configure({ tokens: { '#text': text, '#link': '#pad' } });
    const collector = new ServerStyleCollector();
    receive(serverRender([other], collector), collector);
    other();
    expect(getCSSText()).not.toContain('@property');

    setLabel();
    style({ '#pad': 'Canvas' })();

    for (const name of ['--label-color', '--pad-color', '--link-color']) {
      expect(syntaxesIn(getCSSText(), name)).toBe('*');
    }
  });

  it.each([true, false])(
    'has no type in keyframes before the first style (server CSS: %s)',
    (hasServer) => {
      configure({ tokens: { '#text': text } });
      SheetManager.getConfiguredGraph = createPropertyGraph;
      const collector = new ServerStyleCollector();
      if (hasServer) receive(serverRender([other], collector), collector);

      emitKeyframes({ to: { '#label': '#text' } });
      other();

      expect(syntaxesIn(getCSSText(), '--label-color')).toBe(
        hasServer ? '*' : '<color>,*',
      );
    },
  );

  it('gives no warning about what a later configure() defines', () => {
    enableDevWarnings();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    receive('', new ServerStyleCollector());

    configure({
      tokens: { '#text': text },
      globalStyles: { main: { padding: { _: '2x', '@late': '1x' } } },
    });
    emitKeyframes({ to: { '#label': '#text' } });
    expect(warn).not.toHaveBeenCalled();

    configure({ states: { '@late': '@media(print)' } });
    emitKeyframes({ to: { '#label': '#text' } });
    other();
    expect(warn).not.toHaveBeenCalled();
  });

  it('has no type in another document', () => {
    configure({ tokens: { '#text': text } });
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const root = frame.contentDocument!;

    computeStyles({ '#label': '#text' }, { root });

    expect(syntaxesIn(getCSSText({ root }), '--label-color')).toBe('*');
    // The page has its own references.
    style({ '#text': 'red' })();
    expect(syntaxesIn(getCSSText(), '--label-color')).toBe('');
    frame.remove();
  });

  it('has no type in another injector', () => {
    configure({ tokens: { '#text': text } });
    other();
    const injector = createInjector();
    const rule = {
      selector: 'p',
      declarations: '--a-color: var(--text-color)',
    };
    injector.injectGlobal([rule]);

    expect(syntaxesIn(injector.getCSSText(), '--a-color')).toBe('*');
  });

  it('has no type for a shadow root', () => {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    document.body.append(host);

    setLabel();
    computeStyles({ '#text': text }, { root });

    expect(syntaxesIn(getCSSText(), '--label-color')).toBe('<color>,*');
    host.remove();
  });
});

describe('the at-rules of the server after hydration', () => {
  const mark = (symbols: string) => ({ system: 'cyclic', symbols });
  const pulse = (opacity: number) =>
    emitKeyframes({ to: { opacity } }, { name: 'pulse' });
  const fading = style({
    animation: 'fade 1s',
    '@keyframes': { fade: { to: { opacity: 0 } } },
    '@counter-style': { mark: mark('"-"') },
    '@font-face': { Brand: { src: 'local("Arial")' } },
    '@function': { $$double: { args: ['$value'], result: '(2 * $value)' } },
  });
  const AT_RULES = ['@counter-style', '@font-face', '@function', '@keyframes'];
  const written = () =>
    AT_RULES.filter((atRule) => getCSSText().includes(atRule));

  function hydrate(...renders: Render[]): void {
    const collector = new ServerStyleCollector();
    receive(serverRender(renders, collector), collector);
  }

  it('named keyframes are written after a change', () => {
    hydrate(() => pulse(0.1));
    const p = document.createElement('p');
    p.style.animation = 'pulse 1s linear infinite both';
    document.body.append(p);
    const end = () => {
      const effect = p.getAnimations()[0].effect as KeyframeEffect;
      return effect.getKeyframes().at(-1)!.opacity;
    };

    for (const [i, opacity] of [0.1, 0.2, 0.3, 0.1].entries()) {
      expect(pulse(opacity)).toBe('pulse');

      expect(written()).toEqual(i === 0 ? [] : ['@keyframes']);
      expect(end()).toBe(String(opacity));
    }
    p.remove();
  });

  describe('under a name that has another rule', () => {
    const named = (symbols: string, factor: number): Styles => ({
      '@counter-style': { mark: mark(symbols) },
      '@font-face': { Brand: { src: `local("Font ${factor}")` } },
      '@function': {
        $$times: { args: ['$value'], result: `(${factor} * $value)` },
      },
    });
    const own = named('"-----"', 5);
    const others = named('"."', 1);
    const configureOthers = () =>
      configure({ globalStyles: { '.page': others } });

    /** What React makes of the styles of a Server Component. */
    function receiveInline(styles: Styles): void {
      for (const { href, css } of rscAtRules(createRSCCache(), styles)) {
        const tag = document.createElement('style');
        tag.dataset.precedence = 'tasty';
        tag.dataset.href = href;
        tag.textContent = css;
        document.head.append(tag);
      }
    }

    it.each<[string, () => void, isServerRule?: boolean]>([
      [
        'the configuration',
        () => {
          configureOthers();
          hydrate(other);
        },
      ],
      [
        'the configuration, after a Server Component with the same rule',
        () => {
          configureOthers();
          receiveInline(own);
          hydrate(other);
        },
        true,
      ],
      [
        'another page, after a Server Component with the same rule',
        () => {
          receiveInline(own);
          receiveInline(others);
        },
      ],
    ])('the rule of a component wins: %s', (_, receivePage, isServerRule) => {
      const box = document.createElement('div');
      box.innerHTML =
        '<p style="width: --times(10px)"></p>' +
        '<ol style="display: inline-block; list-style: inside mark"><li></ol>';
      document.body.append(box);
      const p = box.querySelector('p')!;
      const list = box.querySelector('ol')!;

      receivePage();
      other();
      expect(written()).toEqual([]);
      expect(p.offsetWidth).toBe(isServerRule ? 50 : 10);
      const { offsetWidth } = list;

      style({ ...own, order: 2 })();
      expect(p.offsetWidth).toBe(50);
      if (isServerRule) expect(list.offsetWidth).toBe(offsetWidth);
      else expect(list.offsetWidth).toBeGreaterThan(offsetWidth);
      expect(written()).toEqual(['@counter-style', '@font-face', '@function']);
      box.remove();
    });

    it('the definition of a property wins over the one of another page', () => {
      const turn = (initialValue: string): Styles => ({
        '@property': { $rot: angle(initialValue) },
      });
      receiveInline(turn('10deg'));
      receiveInline(turn('20deg'));
      style(turn('10deg'))();

      expect(valueOnPage('--rot')).toBe('10deg');
    });
  });

  it('are known where the browser can not read the stylesheet', () => {
    const collector = new ServerStyleCollector();
    serverRender([fading], collector);
    receive('', collector);
    fading();

    expect(written()).toEqual([]);
  });

  it('are known from a list that comes after the first style', () => {
    other();
    const collector = new ServerStyleCollector();
    serverRender([fading], collector);
    hydrateTastyClasses(collector.getRenderedClassNames());
    fading();

    expect(written()).toEqual([]);
  });

  it('stay when the last class that uses them is collected', () => {
    configure({ gc: { grace: 0 } });
    const fade = { fade: { to: { opacity: 0 } } };
    const late = style({ animation: 'fade 9s', '@keyframes': fade });
    hydrate(fading);
    late();
    cleanup();
    expect(getCSSText()).not.toContain('fade');

    const css = document.querySelector('[data-tastyle-ssr]')!.textContent;
    expect(css).toMatch(/@keyframes fade-/);
    late();
    expect(written()).toEqual([]);
  });

  it('are written to a shadow root, except @font-face', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = host.attachShadow({ mode: 'open' });
    // jsdom gives a shadow root no list of its sheets.
    Object.defineProperty(root, 'styleSheets', { value: undefined });
    hydrate(fading);
    computeStyles(
      {
        animation: 'fade 1s',
        '@keyframes': { fade: { to: { opacity: 0 } } },
        '@counter-style': { mark: mark('"-"') },
        '@font-face': { Brand: { src: 'local("Arial")' } },
      },
      { root },
    );

    expect(getCSSText({ root })).toMatch(/@keyframes fade-/);
    expect(getCSSText({ root })).toContain('@counter-style mark');
    // It has no effect in a shadow root, so it goes to the document.
    expect(getCSSText({ root })).not.toContain('@font-face');
    expect(written()).toEqual([]);
    host.remove();
  });

  it('are written again on a page without the CSS of the server', () => {
    hydrate(fading);
    fading();
    expect(written()).toEqual([]);

    // As after a navigation with the router of Astro.
    document.querySelector('[data-tastyle-ssr]')!.remove();
    window.__TASTY__ = [];
    destroy();
    fading();
    expect(written()).toEqual(AT_RULES);
  });
});

it('another document gets the configured definitions too', () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const root = frame.contentDocument!;
  configure({ properties: configured });

  computeStyles({ '@property': { $rot: angle('10deg') }, order: 1 }, { root });
  // Tasty would infer `transparent` for it.
  computeStyles({ '#current': '#purple' }, { root });

  const page = getComputedStyle(root.documentElement);
  expect(page.getPropertyValue('--rot')).toBe('45deg');
  expect(valuesIn(getCSSText({ root }), '--current-color')).not.toContain(
    'transparent',
  );
  frame.remove();
});

it('another injector keeps the configured definition of the page', () => {
  configure({ properties: configured });
  other();
  const injector = createInjector();
  injector.injectGlobal([{ selector: 'p', declarations: '--rot: 30deg;' }]);
  createInjector().property('$rot', angle('10deg'));

  expect(valueOnPage('--rot')).toBe('45deg');
});

describe('the warning about a definition that is ignored', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    enableDevWarnings();
    resetStyleWarnings();
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    configure({ properties: configured });
  });

  const renders = [
    define('$rot', angle('10deg')),
    define('$rot', angle('20deg')),
    () => emitProperty('$rot', angle('10deg')),
  ];
  const message = expect.stringContaining('"@property --rot"');

  it.each(renders)('is given once in the browser (%#)', (render) => {
    render();
    render();

    expect(warn.mock.calls).toEqual([[message]]);
  });

  it.each(renders)('is given once on the server (%#)', (render) => {
    serverRender([render, render], new ServerStyleCollector());

    expect(warn.mock.calls).toEqual([[message]]);
  });

  it('is not given for an equal definition or an inferred type', () => {
    const equal = [
      define('$rot', { ...angle('45deg'), syntax: '"<angle>"' }),
      define('$gap', { syntax: '<length>', initialValue: '1x' }),
      style({ $rot: '30deg', '#current': '#purple' }),
    ];
    serverRender(equal, new ServerStyleCollector());
    for (const render of equal) render();

    expect(warn).not.toHaveBeenCalled();
  });

  it('is not given when the configuration replaces a default', () => {
    resetConfig();
    configure({
      properties: {
        $gap: { syntax: '<length>', initialValue: '4px' },
        '$border-color': { syntax: '<color>', initialValue: 'rgb(1 2 3)' },
      },
    });
    serverRender([other], new ServerStyleCollector());
    other();

    expect(warn).not.toHaveBeenCalled();
  });
});

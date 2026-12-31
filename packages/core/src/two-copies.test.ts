import type { MockInstance } from 'vitest';

/** Another copy of the module, with a state of its own. */
async function loadCopy() {
  vi.resetModules();
  return import('./config');
}

/** What Tasty reads of a page that has the CSS of a server render. */
function stubPage() {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', { querySelector: () => ({}) });
  vi.stubGlobal('ShadowRoot', class {});
}

let warn: MockInstance<typeof console.warn>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('NODE_ENV', 'development');
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(async () => {
  (await loadCopy()).resetConfig();
  warn.mockRestore();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('two copies of the engine', () => {
  // A prop handler can be from the other copy: in Next.js, Server Components
  // have their own, and all share the handlers.
  it('know what null removes in styles that the other one merged', async () => {
    vi.resetModules();
    const first = await import('./utils/merge-styles');
    vi.resetModules();
    const second = await import('./utils/merge-styles');
    expect(second.mergeStyles).not.toBe(first.mergeStyles);

    const own = first.mergeStyles({ border: null }, { padding: '2x' });
    const handled = second.mergeStyles({ fill: '#purple' }, own);

    expect(first.mergeStyles({ border: true, radius: true }, handled)).toEqual({
      radius: true,
      fill: '#purple',
      padding: '2x',
    });
  });

  it('warn once on a page when both are configured', async () => {
    stubPage();
    const first = await loadCopy();
    const second = await loadCopy();

    first.configure({ states: { '@mobile': '@media(w < 768px)' } });
    second.configure({ states: { '@mobile': '@media(w < 768px)' } });
    first.markStylesGenerated();
    second.markStylesGenerated();

    // The dev server may be about to reload the page.
    expect(warn).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('Two copies of Tasty run on this page'),
    );
  });

  it('warn when only the first one is configured', async () => {
    stubPage();
    (await loadCopy()).configure();
    (await loadCopy()).markStylesGenerated();
    vi.runAllTimers();

    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('do not warn on a server, which can have good reasons for two', async () => {
    (await loadCopy()).configure();
    (await loadCopy()).configure();
    vi.runAllTimers();

    expect(warn).not.toHaveBeenCalled();
  });

  it.each(['test', 'production'])(
    'do not warn, and leave no trace, with NODE_ENV=%s',
    async (mode) => {
      vi.stubEnv('NODE_ENV', mode);
      stubPage();
      (await loadCopy()).configure();
      (await loadCopy()).configure();
      vi.runAllTimers();

      expect(warn).not.toHaveBeenCalled();
      expect(globalThis).not.toHaveProperty('__tastyle_first_copy__');
    },
  );
});

it('one copy that is configured twice does not warn', async () => {
  stubPage();
  const copy = await loadCopy();
  copy.configure({ tokens: { $gap: '4px' } });
  copy.configure({ tokens: { $gap: '8px' } });
  copy.markStylesGenerated();
  vi.runAllTimers();

  expect(warn).not.toHaveBeenCalled();
});

describe('another version of Tasty on the page', () => {
  it('shares no name on globalThis with this one', async () => {
    const { configure } = await loadCopy();
    const { computeStyles } = await import('./compute-styles');
    const { runWithCollector, ServerStyleCollector } = await import('./ssr');

    configure({
      tokens: { $gap: '8px' },
      keyframes: { fade: { from: { opacity: 0 } } },
      properties: { $size: { syntax: '<length>', initialValue: '0px' } },
      fontFaces: { Brand: { src: 'url(brand.woff2)' } },
      counterStyles: { dots: { system: 'cyclic', symbols: '"."' } },
      functions: { $$double: { args: { $n: {} }, result: '$n' } },
      globalStyles: { body: { margin: 0 } },
      baseStyleProps: ['opacity'],
      propHandlers: { noop: (props) => props },
    });
    configure({ polyfills: { functions: true } });
    runWithCollector(new ServerStyleCollector(), () =>
      computeStyles({ color: 'red' }),
    );

    const names = Object.keys(globalThis).filter((name) => /tasty/i.test(name));
    expect(names).toContain('__tastyle_injector__');
    expect(names.filter((name) => !name.startsWith('__tastyle_'))).toEqual([]);
  });
});

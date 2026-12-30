import { computeStyles } from '@tastyle/core/src/compute-styles';
import { configure, resetConfig } from '@tastyle/core/src/config';
import { getRawCSSText } from '@tastyle/core/src/injector';
import { ServerStyleCollector } from '@tastyle/core/src/ssr/collector';
import { registerSSRCollectorGetterGlobal } from '@tastyle/core/src/ssr/ssr-collector-ref';

import { useGlobalStyles } from './useGlobalStyles';
import { useRawCSS } from './useRawCSS';

describe('useRawCSS', () => {
  beforeEach(() => {
    resetConfig();
    configure({ forceTextInjection: true });
    document.head
      .querySelectorAll('[data-tasty-raw]')
      .forEach((element) => element.remove());
  });

  afterEach(() => {
    registerSSRCollectorGetterGlobal(null as never);
    document.head
      .querySelectorAll('[data-tasty-raw]')
      .forEach((element) => element.remove());
    resetConfig();
  });

  it('replaces client CSS in an identified slot', () => {
    useRawCSS('.raw-slot { color: red; }', { id: 'theme' });
    useRawCSS('.raw-slot { color: blue; }', { id: 'theme' });

    const css = getRawCSSText();
    expect(css).toContain('color: blue');
    expect(css).not.toContain('color: red');
  });

  it('deduplicates unidentified client CSS by content', () => {
    const css = '.raw-dedup { color: green; }';
    useRawCSS(css);
    useRawCSS(css);

    expect(getRawCSSText().split(css)).toHaveLength(2);
  });

  it('skips a factory while its identified dependencies are unchanged', () => {
    let calls = 0;
    const factory = () => {
      calls++;
      return `.raw-factory { --call: ${calls}; }`;
    };

    useRawCSS(factory, [1], { id: 'factory' });
    useRawCSS(factory, [1], { id: 'factory' });
    useRawCSS(factory, [2], { id: 'factory' });

    expect(calls).toBe(2);
    expect(getRawCSSText()).toContain('--call: 2');
  });

  describe('wins over all other rules of the same weight', () => {
    const RAW = 'rgb(2, 0, 0)';
    const css = `.tie-global, .tie-parent .tie-component { color: ${RAW}; }`;
    const styles = { color: 'rgb(1 0 0)' };
    let host: HTMLElement;

    beforeEach(() => {
      resetConfig();
      configure({ globalStyles: { '.tie-global': styles } });
      host = document.body.appendChild(document.createElement('div'));
    });

    afterEach(() => host.remove());

    const renderStyle = (root?: ShadowRoot) => {
      // The configured ones are only in the document.
      if (root) useGlobalStyles('.tie-global', styles, { root });
      return computeStyles(styles, { root }).className;
    };

    /** The color of an element with global styles, and of a component. */
    const colors = (className: string, root: HTMLElement | ShadowRoot) => {
      root.innerHTML = `<p class="tie-global"></p>
        <div class="tie-parent"><p class="tie-component"></p></div>`;
      root.querySelector('.tie-component')!.className += ` ${className}`;
      return Array.from(
        root.querySelectorAll('p'),
        (element) => getComputedStyle(element).color,
      );
    };

    it.each(['document', 'shadow root'])('in a %s', (kind) => {
      const root =
        kind === 'document' ? undefined : host.attachShadow({ mode: 'open' });

      const className = renderStyle(root);
      expect(colors(className, root ?? host)).toEqual([
        'rgb(1, 0, 0)',
        'rgb(1, 0, 0)',
      ]);
      useRawCSS(css, { root });

      expect(colors(className, root ?? host)).toEqual([RAW, RAW]);
    });

    it.each(['document', 'shadow root'])(
      'in a %s, before the first style',
      (kind) => {
        const root =
          kind === 'document' ? undefined : host.attachShadow({ mode: 'open' });
        useRawCSS(css, { root });

        expect(colors(renderStyle(root), root ?? host)).toEqual([RAW, RAW]);
      },
    );

    it('on a server', () => {
      const collector = new ServerStyleCollector();
      registerSSRCollectorGetterGlobal(() => collector);
      useRawCSS(css);
      const className = renderStyle();

      const root = host.attachShadow({ mode: 'open' });
      const page = root.appendChild(document.createElement('div'));
      root.appendChild(document.createElement('style')).textContent =
        collector.getCSS();

      expect(colors(className, page)).toEqual([RAW, RAW]);
    });
  });

  it('preserves replacement semantics for SSR slots', () => {
    const collector = new ServerStyleCollector();
    registerSSRCollectorGetterGlobal(() => collector);

    useRawCSS('.ssr-raw { color: red; }', { id: 'theme' });
    useRawCSS('.ssr-raw { color: blue; }', { id: 'theme' });

    expect(collector.getCSS().match(/^\.ssr-raw .*$/gm)).toEqual([
      '.ssr-raw { color: blue; }',
    ]);
  });
});

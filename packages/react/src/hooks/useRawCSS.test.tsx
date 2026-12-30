import { computeStyles } from '@tastyle/core/src/compute-styles';
import { configure, resetConfig } from '@tastyle/core/src/config';
import { getRawCSSText } from '@tastyle/core/src/injector';
import { ServerStyleCollector } from '@tastyle/core/src/ssr/collector';
import { registerSSRCollectorGetterGlobal } from '@tastyle/core/src/ssr/ssr-collector-ref';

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

  describe('wins over a configured rule of the same weight', () => {
    const css = '.raw-tie { color: rgb(2, 0, 0); }';
    let element: HTMLElement;

    beforeEach(() => {
      resetConfig();
      configure({ globalStyles: { '.raw-tie': { color: 'rgb(1 0 0)' } } });
      element = document.body.appendChild(document.createElement('p'));
      element.className = 'raw-tie';
    });

    afterEach(() => element.remove());

    it('in the browser, before the first style', () => {
      useRawCSS(css);
      computeStyles({ padding: '1x' });

      expect(getComputedStyle(element).color).toBe('rgb(2, 0, 0)');
    });

    it('in the browser, after the first style', () => {
      computeStyles({ padding: '1x' });
      expect(getComputedStyle(element).color).toBe('rgb(1, 0, 0)');
      useRawCSS(css);

      expect(getComputedStyle(element).color).toBe('rgb(2, 0, 0)');
    });

    it('on a server', () => {
      const collector = new ServerStyleCollector();
      registerSSRCollectorGetterGlobal(() => collector);
      useRawCSS(css);
      computeStyles({ padding: '1x' });

      const style = document.head.appendChild(document.createElement('style'));
      style.textContent = collector.getCSS();
      const { color } = getComputedStyle(element);
      style.remove();

      expect(color).toBe('rgb(2, 0, 0)');
    });
  });

  it('preserves replacement semantics for SSR slots', () => {
    const collector = new ServerStyleCollector();
    registerSSRCollectorGetterGlobal(() => collector);

    useRawCSS('.ssr-raw { color: red; }', { id: 'theme' });
    useRawCSS('.ssr-raw { color: blue; }', { id: 'theme' });

    expect(collector.getCSS()).toBe('.ssr-raw { color: blue; }');
  });
});

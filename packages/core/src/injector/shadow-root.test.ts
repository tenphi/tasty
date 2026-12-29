import { computeStyles } from '../compute-styles';
import { configure, resetConfig } from '../config';
import { renderStyles } from '../pipeline';
import { emitGlobalStyles } from '../style-functions/global-styles';
import type { Styles } from '../styles/types';

import {
  counterStyle,
  fontFace,
  getCSSText,
  injectGlobal,
  injectRawCSS,
  keyframes,
  property,
} from './index';

const nextFrame = () =>
  new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

describe('shadow roots', () => {
  let host: HTMLElement;
  let root: ShadowRoot;

  beforeEach(() => {
    host = document.createElement('div');
    root = host.attachShadow({ mode: 'open' });
    document.body.append(host);
  });

  afterEach(() => {
    host.remove();
    delete window.__TASTY__;
    resetConfig();
  });

  const add = (styles: Styles) => {
    const element = document.createElement('div');
    element.className = computeStyles(styles, { root }).className;
    root.append(element);
    return element;
  };

  it('registers @property and @font-face in the document', () => {
    const fonts = document.fonts.size;
    property('$root-typed', { syntax: '<length>', initialValue: '7px', root });
    fontFace('RootFont', { src: 'local("Arial")' }, { root });

    expect(getComputedStyle(add({ width: '$root-typed' })).width).toBe('7px');
    expect(document.fonts.size).toBe(fonts + 1);
  });

  it('keeps @counter-style in the root, where names are scoped', () => {
    const list = document.createElement('ol');
    list.style.cssText =
      'list-style: root-count inside; width: max-content; font: 20px monospace';
    list.innerHTML = '<li>x</li>';
    const pageList = document.body.appendChild(list.cloneNode(true)) as Element;
    root.append(list);
    counterStyle(
      'root-count',
      { system: 'cyclic', symbols: '"AAAAAAAAAA"' },
      { root },
    );

    expect(list.offsetWidth).toBeGreaterThan(pageList.clientWidth);
    pageList.remove();
  });

  it('gets its at-rules in jsdom, which gives a root no `styleSheets`', () => {
    Object.defineProperty(root, 'styleSheets', { value: undefined });
    const name = keyframes({ to: { opacity: 0 } }, { root }).toString();
    counterStyle('root-mark', { system: 'cyclic', symbols: '"-"' }, { root });

    expect(getCSSText({ root })).toContain(`@keyframes ${name} {`);
    expect(getCSSText({ root })).toContain('@counter-style root-mark {');
  });

  it('infers the type of a token, so that it can transition', async () => {
    const element = add({
      '$root-move': { _: '100px', on: '300px' },
      width: '$root-move',
      transition: '$$root-move 10s linear',
    });
    const readWidth = () => parseFloat(getComputedStyle(element).width);

    readWidth();
    await nextFrame();
    element.dataset.on = '';
    readWidth();
    await nextFrame();

    expect(readWidth()).toBeLessThan(150);
  });

  it('writes a class that the server wrote for the page only', () => {
    const styles = { padding: '13px' };
    const { className } = computeStyles(styles);
    resetConfig();
    window.__TASTY__ = className.split(' ');

    expect(getComputedStyle(add(styles)).padding).toBe('13px');
  });

  it('puts the states of the host into :host()', () => {
    const styles = {
      paddingTop: { _: '10px', '[disabled]': '20px', on: '30px' },
      Label: { paddingTop: { _: '1px', on: '3px' } },
      opacity: { _: 1, ':has(Icon)': 0.5, '[disabled] & :has(Icon)': 0.2 },
    };
    emitGlobalStyles(':host', styles, { root });
    const label = document.createElement('b');
    label.dataset.element = 'Label';
    root.append(label);
    const read = () =>
      [host, label].map((element) => getComputedStyle(element).paddingTop);

    expect(read()).toEqual(['10px', '1px']);
    host.setAttribute('disabled', '');
    expect(read()).toEqual(['20px', '1px']);
    host.dataset.on = '';
    expect(read()).toEqual(['30px', '3px']);

    // `:has()` looks into the shadow tree, also next to another state.
    const icon = document.createElement('i');
    icon.dataset.element = 'Icon';
    host.append(icon);
    expect(getComputedStyle(host).opacity).toBe('1');
    root.append(icon);
    expect(getComputedStyle(host).opacity).toBe('0.2');
    host.removeAttribute('disabled');
    expect(getComputedStyle(host).opacity).toBe('0.5');
  });

  it('reads strings in the states of a host', () => {
    emitGlobalStyles(
      ':host',
      { opacity: { _: 1, '[title="\\"]:("] & :has(Icon)': 0.5 } },
      { root },
    );
    root.innerHTML = '<i data-element="Icon"></i>';

    expect(getComputedStyle(host).opacity).toBe('1');
    host.title = '"]:(';
    expect(getComputedStyle(host).opacity).toBe('0.5');
  });

  it.each([
    ['another selector of the host', ':host([data-kind=a])', 'on'],
    [
      'another one, next to :has()',
      ':host:host([data-kind=a])',
      'on & !:has(Icon)',
    ],
    ['a state written with :host()', ':host', ':host([data-on])'],
    ['a list of :host()', ':host', ':is(:host([data-on]), :host(.none))'],
    ['a state of @own()', ':host', 'kind & @own(on)'],
    ['@own() next to :has()', ':host', '!:has(Icon) & @own(on)'],
  ])('reads %s', (_, selector, state) => {
    const styles = {
      opacity: { _: 0.9, [state]: 0.5 },
      order: { _: 1, [state]: 2 },
    };
    emitGlobalStyles(selector, styles, { root });
    // A state adds no specificity, so the later of two rules wins.
    emitGlobalStyles(selector, { order: 3 }, { root, id: 'later' });
    host.dataset.kind = 'a';

    expect(getComputedStyle(host).opacity).toBe('0.9');
    host.dataset.on = '';
    expect(getComputedStyle(host).opacity).toBe('0.5');
    expect(getComputedStyle(host).order).toBe('3');
  });

  it('reads the states of an element inside the host', () => {
    const child = document.createElement('p');
    root.append(child);
    host.dataset.kind = 'a';
    emitGlobalStyles(
      ':host([data-kind=a])>p',
      { opacity: { _: 0.9, on: 0.5 } },
      { root },
    );

    expect(getComputedStyle(child).opacity).toBe('0.9');
    child.dataset.on = '';
    expect(getComputedStyle(child).opacity).toBe('0.5');
  });

  it.each(['made in', 'moved to'])(
    'keeps the styles of a root %s an iframe while its host is out',
    (origin) => {
      const iframe = document.createElement('iframe');
      document.body.append(iframe);
      const page = iframe.contentDocument!;
      if (origin === 'made in') {
        host = page.createElement('div');
        root = host.attachShadow({ mode: 'open' });
      }
      page.body.append(host);
      const element = page.createElement('div');
      root.append(element);
      const addClass = (styles: Styles) =>
        element.classList.add(computeStyles(styles, { root }).className);

      addClass({ padding: '13px' });
      injectRawCSS('div { margin: 5px }', { root });
      host.remove();
      addClass({ top: '3px' });
      page.body.append(host);

      const { padding, margin, top } =
        iframe.contentWindow!.getComputedStyle(element);
      expect([padding, margin, top]).toEqual(['13px', '5px', '3px']);
      iframe.remove();
    },
  );

  it('writes to a root of a document without a window', () => {
    const page = document.implementation.createHTMLDocument();
    page.body.append(host);
    computeStyles({ padding: '13px' }, { root });

    expect(getCSSText({ root })).toContain('padding: 13px');
  });

  it('takes the page for a document when a form is called "host"', () => {
    const form = document.createElement('form');
    form.name = 'host';
    document.body.append(form);

    expect('host' in document).toBe(true);
    computeStyles({ padding: '13px' });
    expect(getCSSText()).toContain('padding: 13px');
    form.remove();
  });

  it('writes the tokens of the configuration before global styles', () => {
    configure({ tokens: { '$root-a': '1px', '$root-b': '1px' } });
    const { dispose } = injectGlobal(
      renderStyles({ '$root-a': '2px' }, ':root'),
    );
    const read = (name: string) =>
      getComputedStyle(document.documentElement).getPropertyValue(name);

    expect(read('--root-b')).toBe('1px');
    computeStyles({ padding: '1px' });
    expect(read('--root-a')).toBe('2px');
    dispose();
  });
});

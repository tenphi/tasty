import './astro-client';

import { computeStyles, configure, destroy, resetConfig } from '@tastyle/core';

import { createClassListScript } from './class-list';

/** What `<ClientRouter />` does before it runs the scripts of the new page. */
function navigate(): void {
  for (const style of document.head.querySelectorAll('style')) style.remove();
  document.dispatchEvent(new Event('astro:after-swap'));
}

/** Runs the script of a page with server CSS for these classes. */
function runPageScript(...classNames: string[]): void {
  const template = document.createElement('template');
  template.innerHTML = createClassListScript(classNames, '');
  const script = document.createElement('script');
  script.textContent = template.content.textContent;
  document.head.append(script);
  script.remove();
}

function getPageCSS(): string {
  const styles = document.head.querySelectorAll('style[data-tasty]');
  return Array.from(styles, (style) => style.textContent).join('');
}

describe('@tastyle/astro/client after a navigation of <ClientRouter />', () => {
  beforeEach(() => {
    resetConfig();
    configure({
      forceTextInjection: true,
      globalStyles: { body: { padding: '7px' } },
    });
  });

  afterEach(() => {
    destroy();
    window.__TASTY__ = undefined;
    resetConfig();
  });

  it('the browser writes its styles again', () => {
    const render = () => computeStyles({ padding: '9px' }).className;
    const className = render();
    const css = getPageCSS();
    expect(css).toContain('body { padding: 7px; }');
    expect(css).toContain(`.${className}.${className} { padding: 9px; }`);

    navigate();
    expect(render()).toBe(className);
    expect(getPageCSS()).toBe(css);
  });

  it('only the classes of the new page have CSS of the server', () => {
    const [last, next] = ['9px', '10px'].map(
      (padding) => computeStyles({ padding }).className,
    );
    navigate();
    runPageScript(last);
    navigate();
    expect(window.__TASTY__).toEqual([]);
    runPageScript(next);

    computeStyles({ padding: '9px' });
    computeStyles({ padding: '10px' });
    expect(getPageCSS()).toContain(`.${last}.${last}`);
    expect(getPageCSS()).not.toContain(`.${next}.${next}`);
  });
});

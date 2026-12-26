const _written = new Set<string>();

export function injectCSS(css: string): void {
  if (_written.has(css) || typeof document === 'undefined') return;
  _written.add(css);
  let el = document.head.querySelector(
    'style[data-tasty-static]',
  ) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.setAttribute('data-tasty-static', '');
    document.head.appendChild(el);
  }
  el.appendChild(document.createTextNode(css + '\n'));
}

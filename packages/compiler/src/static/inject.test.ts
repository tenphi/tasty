import { injectCSS } from './inject';

const getStyles = () =>
  document.head.querySelectorAll('style[data-tasty-static]');

describe('injectCSS', () => {
  // The module remembers what it has written, so each test has its own CSS.
  beforeEach(() => {
    document.head.innerHTML = '';
  });

  it('should create a <style> element on first call', () => {
    injectCSS('.create { color: red }');

    expect(getStyles()).toHaveLength(1);
    expect(getStyles()[0].textContent).toBe('.create { color: red }\n');
  });

  it('should write every call into one <style> element', () => {
    injectCSS('.many { color: red }');
    injectCSS('.many { margin: 0 }');

    expect(getStyles()).toHaveLength(1);
    expect(getStyles()[0].textContent).toBe(
      '.many { color: red }\n.many { margin: 0 }\n',
    );
  });

  it('should write the same CSS once', () => {
    injectCSS('.once { color: red }');
    injectCSS('.once { color: red }');

    expect(getStyles()[0].textContent).toBe('.once { color: red }\n');
  });
});

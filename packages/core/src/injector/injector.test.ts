import type { MockInstance } from 'vitest';

import type { StyleResult } from '../pipeline';

import { disableDevWarnings, enableDevWarnings } from '../test/dev-env';
import { resetStyleWarnings } from '../utils/warnings';

import { StyleInjector } from './injector';
import type { StyleInjectorConfig } from './types';

// Helper function to convert CSS string to StyleResult array for testing
function cssToStyleResults(css: string, className = 'test'): StyleResult[] {
  // Handle simple CSS case like '&{ color: red; }'
  if (
    css.includes('&{') &&
    !css.includes('\n') &&
    !css.includes('Title') &&
    !css.includes('@media')
  ) {
    return [
      {
        selector: `.${className}`,
        declarations: css
          .replace(/&\s*\{/, '')
          .replace(/\}$/, '')
          .trim(),
      },
    ];
  }

  // For complex CSS, just return a simple valid CSS rule for testing
  return [
    {
      selector: `.${className}`,
      declarations: 'color: red;',
      atRules: undefined,
    },
  ];
}

/**
 * Comprehensive tests for the StyleInjector.
 * Uses forceTextInjection mode so assertions can read textContent verbatim.
 * The CSSOM path is covered by the suites further down that opt into
 * `forceTextInjection: false`.
 */

describe('StyleInjector', () => {
  let injector: StyleInjector;
  let config: StyleInjectorConfig;

  beforeEach(() => {
    config = {
      forceTextInjection: true,
    };
    injector = new StyleInjector(config);

    document.head.querySelectorAll('[data-tasty]').forEach((el) => el.remove());
  });

  afterEach(() => {
    document.head.querySelectorAll('[data-tasty]').forEach((el) => el.remove());
  });

  describe('inject', () => {
    it('should inject CSS and return className with dispose function', () => {
      const css = '&{ color: red; padding: 10px; }';
      const result = injector.inject(cssToStyleResults(css));

      expect(result.className).toMatch(/^t[a-z0-9]+$/);
      expect(typeof result.dispose).toBe('function');

      const styleElements = document.head.querySelectorAll('[data-tasty]');
      expect(styleElements.length).toBe(1);
    });

    it('should return empty className for empty CSS', () => {
      const result = injector.inject([]);

      expect(result.className).toBe('');
      expect(typeof result.dispose).toBe('function');
    });

    it('reuses the class for repeated identical rules without a cacheKey', () => {
      const css = '&{ color: red; }';
      const registry = injector._sheetManager.getRegistry(document);

      const result1 = injector.inject(cssToStyleResults(css));
      const result2 = injector.inject(cssToStyleResults(css));
      const { className } = result1;

      expect(className).toMatch(/^t[a-z0-9]+$/);
      expect(result2.className).toBe(className);

      // Written once, and both callers hold it.
      expect(injector.getCSSText().match(/color: red/g)).toHaveLength(1);
      expect(registry.pinCounts.get(className)).toBe(2);

      result1.dispose();
      expect(registry.pinCounts.get(className)).toBe(1);
    });

    it('gives rules that differ only in a condition their own class', () => {
      const rule = {
        selector: '',
        declarations: 'color: red;',
        needsClassName: true,
      };
      const classNames = [
        rule,
        { ...rule, atRules: ['@media (min-width: 1px)'] },
        { ...rule, atRules: ['@media (min-width: 2px)'] },
        { ...rule, rootPrefix: ':root[data-schema="dark"]' },
        { ...rule, startingStyle: true },
      ].map((item) => injector.inject([item]).className);

      expect(new Set(classNames).size).toBe(5);
      expect(injector.getCSSText().match(/color: red/g)).toHaveLength(5);
    });

    it('should generate different classNames for different CSS', () => {
      const css1 = '&{ color: red; }';
      const css2 = '&{ color: blue; }';

      const result1 = injector.inject(cssToStyleResults(css1));
      const result2 = injector.inject(cssToStyleResults(css2));

      expect(result1.className).not.toBe(result2.className);
    });

    it('should handle nested selectors', () => {
      const css = `
      &{ color: red; }
      &:hover{ color: blue; }
      Title{ font-size: 18px; }
      .child{ margin: 10px; }
    `;

      const result = injector.inject(cssToStyleResults(css));
      expect(result.className).toMatch(/^t[a-z0-9]+$/);
      expect(result.className).toBeTruthy();
      expect(typeof result.dispose).toBe('function');
    });

    it('should handle media queries', () => {
      const css = `
        &{ color: red; }
        @media (min-width: 768px){ &{ color: blue; } }
      `;

      const result = injector.inject(cssToStyleResults(css));
      expect(result.className).toMatch(/^t[a-z0-9]+$/);
      expect(result.className).toBeTruthy();
      expect(typeof result.dispose).toBe('function');
    });

    it('should use custom root when provided', () => {
      const shadowRoot = document
        .createElement('div')
        .attachShadow({ mode: 'open' });
      const css = '&{ color: red; }';

      const result = injector.inject(cssToStyleResults(css), {
        root: shadowRoot,
      });

      expect(result.className).toMatch(/^t[a-z0-9]+$/);

      expect(document.head.querySelectorAll('[data-tasty]').length).toBe(0);
      expect(shadowRoot.querySelectorAll('[data-tasty]').length).toBe(1);
    });
  });

  describe('global injection', () => {
    it('should inject global CSS rules without class name generation', () => {
      const globalRules = [
        {
          selector: 'body',
          declarations: 'margin: 0; padding: 0;',
        },
        {
          selector: '.header',
          declarations: 'background: blue; color: white;',
        },
        {
          selector: '#main',
          declarations: 'max-width: 1200px;',
        },
      ];

      const result = injector.inject(globalRules);

      expect(result.className).toMatch(/^t[a-z0-9]+$/);
      expect(typeof result.dispose).toBe('function');

      const styleElements = document.head.querySelectorAll('[data-tasty]');
      expect(styleElements.length).toBeGreaterThan(0);

      const allCssText = Array.from(styleElements)
        .map((el) => el.textContent || '')
        .join('');

      expect(allCssText).toContain('body');
      expect(allCssText).toContain('margin: 0');
      expect(allCssText).toContain('.header');
      expect(allCssText).toContain('background: blue');
      expect(allCssText).toContain('#main');
      expect(allCssText).toContain('max-width: 1200px');
    });

    it('should handle global CSS with media queries', () => {
      const globalRules = [
        {
          selector: '.responsive',
          declarations: 'color: red;',
          atRules: ['@media (min-width: 768px)'],
        },
        {
          selector: 'body',
          declarations: 'font-size: 16px;',
        },
      ];

      const result = injector.inject(globalRules);
      expect(result.className).toMatch(/^t[a-z0-9]+$/);

      const styleElements = document.head.querySelectorAll('[data-tasty]');
      const allCssText = Array.from(styleElements)
        .map((el) => el.textContent || '')
        .join('');

      expect(allCssText).toContain('.responsive');
      expect(allCssText).toContain('color: red');
      expect(allCssText).toContain('@media (min-width: 768px)');
      expect(allCssText).toContain('body');
      expect(allCssText).toContain('font-size: 16px');
    });

    it('should handle mixed global and component-style rules', () => {
      const mixedRules = [
        {
          selector: 'body',
          declarations: 'margin: 0;',
        },
        {
          selector: '.t-custom',
          declarations: 'padding: 20px;',
        },
      ];

      const result = injector.inject(mixedRules);
      expect(result.className).toMatch(/^t[a-z0-9]+$/);

      const styleElements = document.head.querySelectorAll('[data-tasty]');
      const allCssText = Array.from(styleElements)
        .map((el) => el.textContent || '')
        .join('');

      expect(allCssText).toContain('body');
      expect(allCssText).toContain('margin: 0');
      expect(allCssText).toContain('.t-custom');
      expect(allCssText).toContain('padding: 20px');
    });

    it('should deduplicate identical global rules', () => {
      const globalRules = [
        {
          selector: 'body',
          declarations: 'margin: 0; font-family: Arial;',
        },
      ];

      const result1 = injector.inject(globalRules);
      const result2 = injector.inject(globalRules);

      expect(result1.className).toMatch(/^t[a-z0-9]+$/);
      expect(result2.className).toMatch(/^t[a-z0-9]+$/);
      expect(result1.className).toBe(result2.className);
    });

    it('should dispose global rules correctly', () => {
      const globalRules = [
        {
          selector: 'body',
          declarations: 'background: lightgray;',
        },
      ];

      const { dispose } = injector.injectGlobal(globalRules);

      expect(
        document.head.querySelectorAll('[data-tasty]').length,
      ).toBeGreaterThan(0);
      expect(injector.getCSSText()).toContain('background: lightgray');

      dispose();

      // The sheet stays around; the rule itself must be gone
      expect(
        document.head.querySelectorAll('[data-tasty]').length,
      ).toBeGreaterThan(0);
      expect(injector.getCSSText()).not.toContain('background: lightgray');
    });

    it('should replace global rules across successive injections', () => {
      const first = injector.injectGlobal([
        { selector: '.card', declarations: 'color: red;' },
      ]);

      first.dispose();
      const second = injector.injectGlobal([
        { selector: '.card', declarations: 'color: blue;' },
      ]);

      second.dispose();
      injector.injectGlobal([
        { selector: '.card', declarations: 'color: green;' },
      ]);

      const css = injector.getCSSText();

      expect(css).toContain('color: green');
      expect(css).not.toContain('color: red');
      expect(css).not.toContain('color: blue');
    });
  });

  describe('component vs global injection comparison', () => {
    it('should handle component injection (with generated class names)', () => {
      const componentRules = cssToStyleResults(
        '&{ color: red; padding: 10px; }',
      );

      const result = injector.inject(componentRules);
      expect(result.className).toMatch(/^t[a-z0-9]+$/);

      const styleElements = document.head.querySelectorAll('[data-tasty]');
      const allCssText = Array.from(styleElements)
        .map((el) => el.textContent || '')
        .join('');

      expect(allCssText).toContain('.test');
      expect(allCssText).toContain('color: red');
      expect(allCssText).toContain('padding');
    });

    it('should handle global injection (with custom selectors)', () => {
      const globalRules = [
        {
          selector: 'body',
          declarations: 'margin: 0; background: #f0f0f0;',
        },
        {
          selector: '.my-component',
          declarations: 'border: 1px solid #ccc; border-radius: 4px;',
        },
      ];

      const result = injector.inject(globalRules);
      expect(result.className).toMatch(/^t[a-z0-9]+$/);

      const styleElements = document.head.querySelectorAll('[data-tasty]');
      const allCssText = Array.from(styleElements)
        .map((el) => el.textContent || '')
        .join('');

      expect(allCssText).toContain('body');
      expect(allCssText).toContain('margin: 0');
      expect(allCssText).toContain('.my-component');
      expect(allCssText).toContain('border: 1px solid');
    });

    it('should handle mixed injection (component + global selectors)', () => {
      const mixedRules = [
        {
          selector: '.t123',
          declarations: 'color: blue;',
        },
        {
          selector: 'body',
          declarations: 'font-family: sans-serif;',
        },
        {
          selector: '.custom-class',
          declarations: 'text-align: center;',
        },
      ];

      const result = injector.inject(mixedRules);
      expect(result.className).toMatch(/^t[a-z0-9]+$/);

      const styleElements = document.head.querySelectorAll('[data-tasty]');
      const allCssText = Array.from(styleElements)
        .map((el) => el.textContent || '')
        .join('');

      expect(allCssText).toContain('.t123');
      expect(allCssText).toContain('color: blue');
      expect(allCssText).toContain('body');
      expect(allCssText).toContain('font-family: sans-serif');
      expect(allCssText).toContain('.custom-class');
      expect(allCssText).toContain('text-align: center');
    });
  });

  describe('dispose and cleanup', () => {
    it('should mark styles as unused when disposed', () => {
      const css = '&{ color: red; }';

      const result = injector.inject(cssToStyleResults(css));
      expect(result.className).toMatch(/^t[a-z0-9]+$/);

      expect(document.head.querySelectorAll('[data-tasty]').length).toBe(1);

      result.dispose();

      expect(document.head.querySelectorAll('[data-tasty]').length).toBe(1);
    });

    it.each([true, false])(
      'releases one reference, however often it runs (batched: %s)',
      (isBatched) => {
        const injector = new StyleInjector({
          forceTextInjection: true,
          batchInjection: isBatched && 'always',
          gc: { grace: 0 },
        });
        const rules: StyleResult[] = [
          { selector: '', declarations: 'color: red;', needsClassName: true },
        ];
        const steps = { from: { opacity: 0 } };
        const [style, otherStyle] = [
          injector.inject(rules),
          injector.inject(rules),
        ];
        const [frames, otherFrames] = [
          injector.keyframes(steps),
          injector.keyframes(steps),
        ];

        style.dispose();
        style.dispose();
        frames.dispose();
        frames.dispose();
        injector.cleanup();
        expect(injector.getCSSText()).toContain('color: red');
        expect(injector.getCSSText()).toContain('@keyframes');

        otherStyle.dispose();
        otherFrames.dispose();
        injector.cleanup();
        expect(injector.getCSSText()).not.toMatch(/color: red|@keyframes/);
      },
    );

    it('should reuse hash-based class name for the same styles after dispose', () => {
      const css = '&{ color: red; }';

      const result1 = injector.inject(cssToStyleResults(css, 't123'));
      const className1 = result1.className;

      result1.dispose();

      const result2 = injector.inject(cssToStyleResults(css, 't123'));

      expect(result2.className).toBe(className1);

      const styleSheets = document.head.querySelectorAll('[data-tasty]').length;
      expect(styleSheets).toBeGreaterThanOrEqual(1);
    });

    it('should handle multiple disposals correctly', () => {
      const results: { dispose: () => void }[] = [];
      for (let i = 0; i < 10; i++) {
        const css = `&{ color: color${i}; }`;
        const result = injector.inject(cssToStyleResults(css));
        results.push(result);
      }

      results.forEach((result) => result.dispose());

      expect(document.head.querySelectorAll('[data-tasty]').length).toBe(1);
      expect(results.length).toBe(10);
    });

    it('should force bulk cleanup when cleanup() is called', () => {
      const css = '&{ color: red; }';
      const result = injector.inject(cssToStyleResults(css));
      result.dispose();

      injector.cleanup();
    });
  });

  describe('getCSSText', () => {
    it('should return CSS text from all sheets', () => {
      const css1 = '&{ color: red; }';
      const css2 = '&{ background: blue; }';

      injector.inject(cssToStyleResults(css1));
      injector.inject(cssToStyleResults(css2));

      const cssText = injector.getCSSText();

      expect(cssText).toContain('color: red');
      expect(cssText).toContain('background: blue');
    });

    it('should return empty string when no styles injected', () => {
      const cssText = injector.getCSSText();
      expect(cssText.trim()).toBe('');
    });

    it('should get CSS from specific root', () => {
      const shadowRoot = document
        .createElement('div')
        .attachShadow({ mode: 'open' });

      injector.inject(cssToStyleResults('&{ color: red; }'));

      injector.inject(cssToStyleResults('&{ color: blue; }'), {
        root: shadowRoot,
      });

      const documentCss = injector.getCSSText();
      const shadowCss = injector.getCSSText({ root: shadowRoot });

      expect(documentCss).toContain('color: red');
      expect(documentCss).not.toContain('color: blue');

      expect(shadowCss).toContain('color: blue');
      expect(shadowCss).not.toContain('color: red');
    });
  });

  describe('destroy', () => {
    it('should clean up all resources for a root', () => {
      injector.inject(cssToStyleResults('&{ color: red; }'));
      injector.inject(cssToStyleResults('&{ background: blue; }'));

      expect(
        document.head.querySelectorAll('[data-tasty]').length,
      ).toBeGreaterThan(0);

      injector.destroy();

      expect(document.head.querySelectorAll('[data-tasty]').length).toBe(0);
    });

    it('should clean up specific root only', () => {
      const shadowRoot = document
        .createElement('div')
        .attachShadow({ mode: 'open' });

      injector.inject(cssToStyleResults('&{ color: red; }'));
      injector.inject(cssToStyleResults('&{ color: blue; }'), {
        root: shadowRoot,
      });

      expect(document.head.querySelectorAll('[data-tasty]').length).toBe(1);
      expect(shadowRoot.querySelectorAll('[data-tasty]').length).toBe(1);

      injector.destroy(shadowRoot);

      expect(document.head.querySelectorAll('[data-tasty]').length).toBe(1);
      expect(shadowRoot.querySelectorAll('[data-tasty]').length).toBe(0);
    });
  });

  describe('error handling', () => {
    it('should handle malformed CSS gracefully', () => {
      const malformedCss = '&{ color: red; background: ; }';

      expect(() => {
        const result = injector.inject(cssToStyleResults(malformedCss));
        expect(result.className).toBeDefined();
        expect(typeof result.dispose).toBe('function');
      }).not.toThrow();
    });

    it('should handle injection failures gracefully', () => {
      const mockSheet = {
        insertRule: vi.fn(() => {
          throw new Error('Mock injection failure');
        }),
        deleteRule: vi.fn(),
        cssRules: [],
      };

      const originalCreateElement = document.createElement;
      document.createElement = vi.fn().mockReturnValue({
        sheet: mockSheet,
        setAttribute: vi.fn(),
        style: {},
      }) as unknown as typeof document.createElement;

      const originalAppendChild = document.head.appendChild;
      document.head.appendChild =
        vi.fn() as unknown as typeof document.head.appendChild;

      try {
        const result = injector.inject(cssToStyleResults('&{ color: red; }'));
        expect(result.className).toMatch(/^t[a-z0-9]+$/);
        expect(typeof result.dispose).toBe('function');
      } finally {
        document.createElement = originalCreateElement;
        document.head.appendChild = originalAppendChild;
      }
    });
  });

  describe('injectRawCSS', () => {
    test('injects raw CSS and returns dispose function', () => {
      const injector = new StyleInjector();
      const css = `
        body { margin: 0; padding: 0; }
        .my-class { color: red; }
      `;

      const { dispose } = injector.injectRawCSS(css);

      const rawCSS = injector.getRawCSSText();
      expect(rawCSS).toContain('body { margin: 0; padding: 0; }');
      expect(rawCSS).toContain('.my-class { color: red; }');

      dispose();
      const afterDispose = injector.getRawCSSText();
      expect(afterDispose).not.toContain('body { margin: 0;');
    });

    test('handles multiple raw CSS injections', () => {
      const injector = new StyleInjector();
      const { dispose: dispose1 } = injector.injectRawCSS(
        '.first { color: blue; }',
      );
      const { dispose: dispose2 } = injector.injectRawCSS(
        '.second { color: green; }',
      );

      const rawCSS = injector.getRawCSSText();
      expect(rawCSS).toContain('.first { color: blue; }');
      expect(rawCSS).toContain('.second { color: green; }');

      dispose1();
      const afterFirst = injector.getRawCSSText();
      expect(afterFirst).not.toContain('.first');
      expect(afterFirst).toContain('.second');

      dispose2();
      const afterSecond = injector.getRawCSSText();
      expect(afterSecond).not.toContain('.second');
    });

    test('handles empty CSS gracefully', () => {
      const injector = new StyleInjector();
      const { dispose } = injector.injectRawCSS('');
      expect(injector.getRawCSSText()).toBe('');
      dispose();
    });

    test('handles whitespace-only CSS gracefully', () => {
      const injector = new StyleInjector();
      const { dispose } = injector.injectRawCSS('   \n\t  ');
      dispose();
    });

    test('raw CSS is separate from tasty CSS', () => {
      const injector = new StyleInjector();

      const result = injector.inject([
        { selector: '.t-test', declarations: 'color: purple;' },
      ]);

      const { dispose: rawDispose } = injector.injectRawCSS(
        '.raw { color: orange; }',
      );

      const tastyCSS = injector.getCSSText();
      expect(tastyCSS).toContain('.t-test');
      expect(tastyCSS).toContain('color: purple');
      expect(tastyCSS).not.toContain('.raw');

      const rawCSS = injector.getRawCSSText();
      expect(rawCSS).toContain('.raw { color: orange; }');
      expect(rawCSS).not.toContain('.t-test');

      result.dispose();
      rawDispose();
    });

    test('handles complex CSS with at-rules', () => {
      const injector = new StyleInjector();
      const css = `
        @font-face {
          font-family: 'Test';
          src: url('/test.woff2') format('woff2');
        }
        
        @media (max-width: 768px) {
          .mobile { display: block; }
        }
        
        @keyframes slide {
          from { transform: translateX(-100%); }
          to { transform: translateX(0); }
        }
      `;

      const { dispose } = injector.injectRawCSS(css);

      const rawCSS = injector.getRawCSSText();
      expect(rawCSS).toContain('@font-face');
      expect(rawCSS).toContain('@media (max-width: 768px)');
      expect(rawCSS).toContain('@keyframes slide');

      dispose();
    });
  });

  describe('autoPropertyTypes', () => {
    it('should auto-register @property for custom properties in inject()', () => {
      const rules: StyleResult[] = [
        {
          selector: '.t0',
          declarations: '--pulse-scale: 1; --gap: 10px',
        },
      ];
      injector.inject(rules);

      expect(injector.isPropertyDefined('$pulse-scale')).toBe(true);
      expect(injector.isPropertyDefined('$gap')).toBe(true);
    });

    it('should auto-register @property for --*-color properties', () => {
      const rules: StyleResult[] = [
        {
          selector: '.t0',
          declarations: '--theme-color: var(--purple-color)',
        },
      ];
      injector.inject(rules);

      expect(injector.isPropertyDefined('#theme')).toBe(true);
    });

    it('should auto-register @property for keyframe custom properties', () => {
      injector.keyframes(
        {
          from: { '--pulse-scale': '0.9' as unknown as number },
          to: { '--pulse-scale': '1.1' as unknown as number },
        },
        { name: 'pulse' },
      );

      expect(injector.isPropertyDefined('$pulse-scale')).toBe(true);
    });

    it('should auto-register @property for global rules', () => {
      const globalRules: StyleResult[] = [
        {
          selector: ':root',
          declarations: '--spacing: 8px',
        },
      ];
      injector.injectGlobal(globalRules);

      expect(injector.isPropertyDefined('$spacing')).toBe(true);
    });

    it('gives a reference the type of a property of the same rules only', () => {
      const inject = (declarations: string) =>
        injector.inject([{ selector: '.t0', declarations }]);

      inject('--a: var(--b)');
      inject('--b: 42');
      inject('--c: var(--b)');
      expect(injector.isPropertyDefined('$a')).toBe(false);
      expect(injector.isPropertyDefined('$c')).toBe(false);

      inject('--c: var(--b); --b: 42');
      expect(injector.isPropertyDefined('$c')).toBe(true);
    });

    it('should disable auto-injection when autoPropertyTypes is false', () => {
      const noAutoInjector = new StyleInjector({
        forceTextInjection: true,
        autoPropertyTypes: false,
      });

      const rules: StyleResult[] = [
        {
          selector: '.t0',
          declarations: '--scale: 1; --gap: 10px',
        },
      ];
      noAutoInjector.inject(rules);

      expect(noAutoInjector.isPropertyDefined('$scale')).toBe(false);
      expect(noAutoInjector.isPropertyDefined('$gap')).toBe(false);
    });

    it('should not override explicit @property definitions', () => {
      injector.property('$scale', {
        syntax: '<number>',
        inherits: false,
        initialValue: '1',
      });

      const rules: StyleResult[] = [
        {
          selector: '.t0',
          declarations: '--scale: 2',
        },
      ];
      injector.inject(rules);

      expect(injector.isPropertyDefined('$scale')).toBe(true);
    });
  });

  describe('property() — color tokens', () => {
    it('registers a single `<color>` property for a #name token', () => {
      injector.property('#accent', {
        initialValue: 'rgb(128 0 255)',
      });

      const cssText = injector.getCSSText();
      expect(cssText).toContain('@property --accent-color');
      expect(cssText).toContain('syntax: "<color>"');
      expect(injector.isPropertyDefined('#accent')).toBe(true);
    });

    it('does not register a channel-components companion', () => {
      injector.property('#brand', {
        initialValue: 'rgb(255 0 0)',
      });

      const cssText = injector.getCSSText();
      expect(cssText).not.toContain('--brand-color-rgb');
      expect(injector.isPropertyDefined('$brand-color-rgb')).toBe(false);
    });

    it('registers a non-color property under its own name only', () => {
      injector.property('$rotation', {
        syntax: '<angle>',
        inherits: false,
        initialValue: '0deg',
      });

      expect(injector.isPropertyDefined('$rotation')).toBe(true);
      expect(injector.isPropertyDefined('$rotation-rgb')).toBe(false);
    });
  });

  describe('fontFace', () => {
    it('should inject a @font-face rule', () => {
      injector.fontFace('Brand Sans', {
        src: 'url("/fonts/brand.woff2") format("woff2")',
        fontDisplay: 'swap',
      });

      const cssText = injector.getCSSText();
      expect(cssText).toContain('@font-face');
      expect(cssText).toContain('Brand Sans');
    });

    it('should deduplicate identical font-face rules', () => {
      const desc = {
        src: 'url("/fonts/brand.woff2") format("woff2")',
        fontWeight: 400 as const,
      };

      injector.fontFace('Brand Sans', desc);
      injector.fontFace('Brand Sans', desc);

      const cssText = injector.getCSSText();
      const matches = cssText.match(/@font-face/g);
      expect(matches?.length).toBe(1);
    });

    it('should allow different font-face rules for same family', () => {
      injector.fontFace('Brand Sans', {
        src: 'url("/fonts/regular.woff2") format("woff2")',
        fontWeight: 400 as const,
      });
      injector.fontFace('Brand Sans', {
        src: 'url("/fonts/bold.woff2") format("woff2")',
        fontWeight: 700 as const,
      });

      const cssText = injector.getCSSText();
      const matches = cssText.match(/@font-face/g);
      expect(matches?.length).toBe(2);
    });
  });

  describe('counterStyle', () => {
    it('should inject a @counter-style rule', () => {
      injector.counterStyle('thumbs', {
        system: 'cyclic',
        symbols: '"👍"',
        suffix: '" "',
      });

      const cssText = injector.getCSSText();
      expect(cssText).toContain('@counter-style');
      expect(cssText).toContain('thumbs');
    });

    it('should deduplicate by name (first wins)', () => {
      injector.counterStyle('thumbs', {
        system: 'cyclic',
        symbols: '"👍"',
        suffix: '" "',
      });
      injector.counterStyle('thumbs', {
        system: 'cyclic',
        symbols: '"★"',
        suffix: '" "',
      });

      const cssText = injector.getCSSText();
      const matches = cssText.match(/@counter-style/g);
      expect(matches?.length).toBe(1);
      expect(cssText).toContain('"👍"');
    });

    it('should allow different counter-style names', () => {
      injector.counterStyle('thumbs', {
        system: 'cyclic',
        symbols: '"👍"',
        suffix: '" "',
      });
      injector.counterStyle('stars', {
        system: 'cyclic',
        symbols: '"★"',
        suffix: '" "',
      });

      const cssText = injector.getCSSText();
      const matches = cssText.match(/@counter-style/g);
      expect(matches?.length).toBe(2);
    });

    it('should not let a weak (global) definition clobber an existing one', () => {
      injector.counterStyle('thumbs', { system: 'cyclic', symbols: '"★"' });
      injector.counterStyle(
        'thumbs',
        { system: 'cyclic', symbols: '"👍"' },
        { weak: true },
      );

      const cssText = injector.getCSSText();
      const matches = cssText.match(/@counter-style/g);
      expect(matches?.length).toBe(1);
      expect(cssText).toContain('"★"');
      expect(cssText).not.toContain('"👍"');
    });

    it('should be idempotent for repeated definitions of the same name', () => {
      injector.counterStyle('thumbs', { system: 'cyclic', symbols: '"★"' });
      injector.counterStyle('thumbs', { system: 'cyclic', symbols: '"★"' });

      const cssText = injector.getCSSText();
      const matches = cssText.match(/@counter-style/g);
      expect(matches?.length).toBe(1);
    });
  });

  describe('func', () => {
    it('should inject a @function rule with parsed result', () => {
      injector.func('$$negative', {
        args: ['$value'],
        result: '(-1 * $value)',
      });

      const cssText = injector.getCSSText();
      expect(cssText).toContain(
        '@function --negative(--value) { result: calc(-1 * var(--value)); }',
      );
    });

    it('should deduplicate by function name (first wins)', () => {
      injector.func('$$f', { args: ['$value'], result: '$value' });
      injector.func('$$f', { args: ['$value'], result: '(2 * $value)' });

      const cssText = injector.getCSSText();
      const matches = cssText.match(/@function/g);
      expect(matches?.length).toBe(1);
      expect(cssText).toContain('result: var(--value);');
    });

    it('should allow different function names', () => {
      injector.func('$$a', { args: ['$x'], result: '$x' });
      injector.func('$$b', { args: ['$x'], result: '$x' });

      const cssText = injector.getCSSText();
      const matches = cssText.match(/@function/g);
      expect(matches?.length).toBe(2);
    });

    it('should emit local variables and return type', () => {
      injector.func('$$shadow', {
        args: { $color: { syntax: '<color>', default: 'inherit' } },
        returns: '<color>',
        $offset: '2px',
        result: '$offset $offset ($color, black)',
      });

      const cssText = injector.getCSSText();
      expect(cssText).toContain(
        '@function --shadow(--color <color>: inherit) returns <color>',
      );
      expect(cssText).toContain('--offset: 2px;');
      expect(cssText).toContain(
        'result: var(--offset) var(--offset) var(--color, black);',
      );
    });

    it('should not let a weak (global) definition clobber an existing one', () => {
      injector.func('$$f', { args: ['$value'], result: '(2 * $value)' });
      injector.func(
        '$$f',
        { args: ['$value'], result: '$value' },
        { weak: true },
      );

      const cssText = injector.getCSSText();
      const matches = cssText.match(/@function/g);
      expect(matches?.length).toBe(1);
      expect(cssText).toContain('result: calc(2 * var(--value));');
      expect(cssText).not.toContain('result: var(--value);');
    });

    it('should be idempotent for repeated definitions of the same name', () => {
      injector.func('$$f', { args: ['$value'], result: '$value' });
      injector.func('$$f', { args: ['$value'], result: '$value' });

      const cssText = injector.getCSSText();
      const matches = cssText.match(/@function/g);
      expect(matches?.length).toBe(1);
    });
  });
});

// ---------------------------------------------------------------------------
// getCSSTextForClasses — adopted mode (real constructable stylesheets)
// ---------------------------------------------------------------------------
describe('StyleInjector getCSSTextForClasses (adopted mode)', () => {
  let injector: StyleInjector;
  let shadowRoot: ShadowRoot;
  let host: HTMLDivElement;

  beforeEach(() => {
    injector = new StyleInjector({});

    host = document.createElement('div');
    document.body.appendChild(host);
    shadowRoot = host.attachShadow({ mode: 'open' });
  });

  afterEach(() => {
    injector.destroy(shadowRoot);
    host.remove();
  });

  it('reads CSS from constructable sheets in adopted mode', () => {
    const rules: StyleResult[] = [
      { selector: '.t0', declarations: 'color: red;' },
    ];

    const result = injector.inject(rules, {
      root: shadowRoot,
      cacheKey: 'adopted-test',
    });

    const css = injector.getCSSTextForClasses(new Set([result.className]), {
      root: shadowRoot,
    });

    expect(css).toContain('color: red');
    result.dispose();
  });
});

// The browser keeps fewer rules than the text has: jsdom drops most at-rules.
it('getCSSTextForClasses() reads the text when the browser drops a rule', () => {
  const injector = new StyleInjector({ forceTextInjection: true });
  injector.inject([{ selector: '.a::-moz-x', declarations: 'order: 1' }]);
  const [first, second] = [2, 3].map((order) =>
    injector.inject([
      { selector: '.b', declarations: `order: ${order}` },
      { selector: '.b:hover', declarations: `order: ${order}0` },
    ]),
  );

  expect(injector.getCSSTextForClasses([second.className])).toBe(
    '.b { order: 3 }\n.b:hover { order: 30 }',
  );
  expect(
    injector.getCSSTextForClasses([first.className, second.className]),
  ).toBe(
    '.b { order: 2 }\n.b:hover { order: 20 }\n.b { order: 3 }\n.b:hover { order: 30 }',
  );
  injector.destroy();
});

// ---------------------------------------------------------------------------
// namePrefix — custom-prefix injector
// ---------------------------------------------------------------------------
describe('StyleInjector namePrefix', () => {
  let injector: StyleInjector;

  beforeEach(() => {
    injector = new StyleInjector({
      forceTextInjection: true,
      namePrefix: 'mb',
    });
    document.head.querySelectorAll('[data-tasty]').forEach((el) => el.remove());
  });

  afterEach(() => {
    document.head.querySelectorAll('[data-tasty]').forEach((el) => el.remove());
  });

  it('uses the configured prefix for class names', () => {
    const result = injector.inject(cssToStyleResults('&{ color: red; }'), {
      cacheKey: 'name-prefix-test',
    });

    expect(result.className).toMatch(/^mb[a-z0-9]+$/);
    expect(result.className).not.toMatch(/^t[a-z0-9]+$/);

    result.dispose();
  });

  it('uses the configured prefix for keyframe names', () => {
    const kf = injector.keyframes({
      from: { opacity: 0 },
      to: { opacity: 1 },
    });

    expect(kf.toString()).toMatch(/^mbkf[a-z0-9]+$/);
    kf.dispose();
  });

  it('produces stable class names across two injectors with the same prefix', () => {
    const a = new StyleInjector({
      forceTextInjection: true,
      namePrefix: 'mb',
    });
    const b = new StyleInjector({
      forceTextInjection: true,
      namePrefix: 'mb',
    });

    const ra = a.inject(cssToStyleResults('&{ color: red; }'), {
      cacheKey: 'shared-key',
    });
    const rb = b.inject(cssToStyleResults('&{ color: red; }'), {
      cacheKey: 'shared-key',
    });

    expect(ra.className).toBe(rb.className);
    ra.dispose();
    rb.dispose();
  });

  it('produces different class names for the same content under different prefixes', () => {
    const a = new StyleInjector({
      forceTextInjection: true,
      namePrefix: 't',
    });
    const b = new StyleInjector({
      forceTextInjection: true,
      namePrefix: 'ts',
    });

    const ra = a.inject(cssToStyleResults('&{ color: red; }'), {
      cacheKey: 'shared-key',
    });
    const rb = b.inject(cssToStyleResults('&{ color: red; }'), {
      cacheKey: 'shared-key',
    });

    expect(ra.className.startsWith('t')).toBe(true);
    expect(rb.className.startsWith('ts')).toBe(true);
    expect(ra.className).not.toBe(rb.className);
    ra.dispose();
    rb.dispose();
  });

  it('GC only collects classes carrying the configured prefix', () => {
    const gcInjector = new StyleInjector({
      forceTextInjection: true,
      namePrefix: 'mb',
      gc: { capacity: 0, grace: 0 },
    });
    const { className, dispose } = gcInjector.inject(
      cssToStyleResults('&{ color: red; }'),
      { cacheKey: 'gc-prefix-test' },
    );

    expect(className).toMatch(/^mb[a-z0-9]+$/);

    // A default-prefix class on the page must not read as this injector's
    // class being live, and must not stop it collecting.
    const stranger = document.createElement('div');
    stranger.className = 't999';
    document.body.appendChild(stranger);

    dispose();

    expect(gcInjector.gc({ force: true })).toBe(1);

    stranger.remove();
    gcInjector.destroy();
  });

  it.each([
    // What React makes of a <style href precedence>
    {
      attributes: {
        'data-precedence': 'tasty',
        'data-href': '@face mbabc123 @frames',
      },
      isHydrated: true,
    },
    // This one leaves with its element.
    { attributes: { 'data-tasty-rsc': '' }, isHydrated: false },
  ])(
    'reads the names of <style> with $attributes: $isHydrated',
    ({ attributes, isHydrated }) => {
      const rscInjector = new StyleInjector({
        forceTextInjection: true,
        namePrefix: 'mb',
      });

      // Simulate an RSC inline style block: doubled-specificity selector for
      // an `mb`-prefixed class, plus an unrelated keyframe (must not match).
      const rscStyle = document.createElement('style');
      for (const [name, value] of Object.entries(attributes)) {
        rscStyle.setAttribute(name, value);
      }
      rscStyle.textContent =
        '.mbabc123.mbabc123 { color: red } @keyframes mbkf0 { 0%{opacity:0} }';
      document.head.appendChild(rscStyle);

      try {
        // The first new class reads the tags.
        rscInjector.inject(cssToStyleResults('&{ color: blue; }'), {
          cacheKey: 'force-rsc-sync',
        });

        const registry = rscInjector['sheetManager'].getRegistry(document);
        expect(registry.rules.has('mbabc123')).toBe(isHydrated);
        expect([...registry.serverAtRules]).toEqual(
          isHydrated ? ['@face', '@frames'] : [],
        );
        // An at-rule is no class.
        expect([...registry.rules.keys()].join()).not.toMatch(/@|mbkf0/);
      } finally {
        rscStyle.remove();
        rscInjector.destroy();
      }
    },
  );
});

// ---------------------------------------------------------------------------
// @property rejection handling (Safari < 16.4, Firefox < 128, and any other
// engine that doesn't implement @property at all)
// ---------------------------------------------------------------------------
// Suppress no-op lint rule: vi.spyOn requires a function argument.
function noop(): void {
  /* no-op */
}

/**
 * Make the engine behave as if it had no `@property` support: every
 * `@property` rule is rejected, the support probe in `SheetManager` included.
 *
 * These suites run in Chromium, which implements `@property`, so the
 * degradation path has to be simulated. It used to come for free from
 * happy-dom rejecting the rules natively — an incidental gap that would have
 * silently stopped covering this branch the day happy-dom added support.
 */
function simulateNoAtPropertySupport() {
  const originalInsertRule = CSSStyleSheet.prototype.insertRule;

  return vi
    .spyOn(CSSStyleSheet.prototype, 'insertRule')
    .mockImplementation(function (
      this: CSSStyleSheet,
      rule: string,
      index?: number,
    ) {
      if (rule.includes('@property ')) {
        throw new DOMException('Failed to parse the rule.', 'SyntaxError');
      }
      return originalInsertRule.call(this, rule, index);
    });
}

describe('StyleInjector @property rejection handling', () => {
  beforeEach(() => {
    resetStyleWarnings();
    enableDevWarnings();
  });

  afterEach(() => {
    disableDevWarnings();
    document.head.querySelectorAll('[data-tasty]').forEach((el) => el.remove());
    vi.restoreAllMocks();
  });

  it('marks the property as injected even when the engine rejects the rule', () => {
    const insertRuleSpy = simulateNoAtPropertySupport();
    const injector = new StyleInjector({ forceTextInjection: false });
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(noop);

    try {
      injector.property('#accent', { initialValue: 'red' });

      // Even though the underlying insertRule threw, the registry must
      // remember the attempt so subsequent calls do not re-attempt it.
      expect(injector.isPropertyDefined('#accent')).toBe(true);

      // Calling property() again for the same token must short-circuit.
      injector.property('#accent', { initialValue: 'red' });
    } finally {
      insertRuleSpy.mockRestore();
      injector.destroy();
      warnSpy.mockRestore();
    }
  });

  it('suppresses the "Browser rejected CSS rule" warning for @property when the engine has no @property support', () => {
    const insertRuleSpy = simulateNoAtPropertySupport();
    const injector = new StyleInjector({ forceTextInjection: false });
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(noop);

    try {
      // Multiple distinct color tokens — all rejected by the engine — must
      // not flood the console; the per-registry probe should detect the
      // missing @property support after the first failure and silence the
      // rest.
      injector.property('#accent', { initialValue: 'red' });
      injector.property('#brand', { initialValue: 'blue' });
      injector.property('#muted', { initialValue: 'gray' });

      // The rule for an inferred type is in a layer.
      injector.inject([
        { selector: '.t0', declarations: '--accent-color: red; --turn: 1turn' },
      ]);
      injector.inject([
        { selector: '.t1', declarations: '--brand-color: blue; --size: 1px' },
      ]);

      const atPropertyWarnings = warnSpy.mock.calls.filter((args) => {
        const [first, second] = args;
        return (
          typeof first === 'string' &&
          first.startsWith('[Tasty] Browser rejected CSS rule:') &&
          typeof second === 'string' &&
          second.includes('@property ')
        );
      });

      expect(atPropertyWarnings).toHaveLength(0);
    } finally {
      insertRuleSpy.mockRestore();
      injector.destroy();
      warnSpy.mockRestore();
    }
  });

  it('still warns for invalid @property definitions when the engine supports @property', () => {
    const injector = new StyleInjector({ forceTextInjection: false });
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(noop);

    // An engine that supports @property in general but rejects this specific
    // (hypothetically) invalid rule. The probe rule must succeed; only
    // `--bad-prop` should throw.
    const originalInsertRule = CSSStyleSheet.prototype.insertRule;
    const insertRuleSpy = vi
      .spyOn(CSSStyleSheet.prototype, 'insertRule')
      .mockImplementation(function (
        this: CSSStyleSheet,
        rule: string,
        index?: number,
      ) {
        if (rule.startsWith('@property ') && rule.includes('--bad-prop')) {
          throw new DOMException('Failed to parse the rule.', 'SyntaxError');
        }
        return originalInsertRule.call(this, rule, index);
      });

    try {
      injector.property('$bad-prop', {
        syntax: '<color>',
        initialValue: 'transparent',
      });

      const matched = warnSpy.mock.calls.some((args) => {
        const [first, second] = args;
        return (
          typeof first === 'string' &&
          first.startsWith('[Tasty] Browser rejected CSS rule:') &&
          typeof second === 'string' &&
          second.includes('--bad-prop')
        );
      });

      expect(matched).toBe(true);
    } finally {
      insertRuleSpy.mockRestore();
      injector.destroy();
      warnSpy.mockRestore();
    }
  });
});

describe('StyleInjector rejected rules', () => {
  let warnSpy: MockInstance<typeof console.warn>;

  beforeEach(() => {
    resetStyleWarnings();
    enableDevWarnings();
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(noop);
  });

  afterEach(() => {
    disableDevWarnings();
    warnSpy.mockRestore();
  });

  function injectSelector(selector: string) {
    const injector = new StyleInjector({ forceTextInjection: false });
    injector.inject([{ selector, declarations: 'color: red' }]);
    injector.destroy();
  }

  it('warns once about each rule', () => {
    injectSelector('.t0::before:first-child');
    injectSelector('.t0::before:first-child');
    injectSelector('.t0, .t0::before:last-child');

    expect(warnSpy.mock.calls.map(([, css]) => css)).toEqual([
      '.t0::before:first-child { color: red }',
      '.t0::before:last-child { color: red }',
    ]);
  });

  it('expects a selector for another browser to be rejected', () => {
    injectSelector('.t0::-moz-range-thumb');
    injectSelector('.t0, .t0:-moz-placeholder');

    expect(warnSpy).not.toHaveBeenCalled();
  });
});

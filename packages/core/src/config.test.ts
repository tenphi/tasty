import { computeStyles } from './compute-styles';
import { configure, resetConfig, getNamePrefix } from './config';
import { getGlobalConfigTokens, getGlobalStyles } from './config-resources';
import { createInjector, destroy, getCSSText } from './injector';
import { emitGlobalStyles } from './style-functions/global-styles';
import type { Styles } from './styles/types';

it('createInjector() leaves the mode of the page alone', () => {
  resetConfig();
  const own = createInjector();
  computeStyles({ opacity: 0.5 });

  // `insertRule()` leaves no text in the element.
  expect(document.querySelector('[data-tasty]')!.textContent).toBe('');
  own.destroy();
  destroy();
  resetConfig();
});

describe('configure() presets', () => {
  beforeEach(() => {
    resetConfig();
  });

  afterEach(() => {
    resetConfig();
  });

  it('should generate typography tokens from presets', () => {
    configure({
      presets: {
        h1: { fontSize: '32px', lineHeight: '1.2', fontWeight: '700' },
      },
    });

    const tokens = getGlobalConfigTokens();
    expect(tokens).toBeDefined();
    expect(tokens!['$h1-font-size']).toBe('32px');
    expect(tokens!['$h1-line-height']).toBe('1.2');
    expect(tokens!['$h1-font-weight']).toBe('700');
    expect(tokens!['$h1-letter-spacing']).toBe('normal');
  });

  it('should let explicit tokens override preset-generated tokens', () => {
    configure({
      presets: {
        t2: { fontSize: '16px', lineHeight: '1.5', fontWeight: '400' },
      },
      tokens: {
        '$t2-font-weight': '500',
      },
    });

    const tokens = getGlobalConfigTokens();
    expect(tokens!['$t2-font-weight']).toBe('500');
    expect(tokens!['$t2-font-size']).toBe('16px');
  });

  it('should merge plugin presets with config presets', () => {
    configure({
      plugins: [
        {
          name: 'test-plugin',
          presets: {
            t1: { fontSize: '20px', lineHeight: '1.5', fontWeight: '400' },
          },
        },
      ],
      presets: {
        t2: { fontSize: '16px', lineHeight: '1.5', fontWeight: '400' },
      },
    });

    const tokens = getGlobalConfigTokens();
    expect(tokens!['$t1-font-size']).toBe('20px');
    expect(tokens!['$t2-font-size']).toBe('16px');
  });

  it('should support state maps in preset values', () => {
    configure({
      presets: {
        t2: {
          fontSize: '16px',
          lineHeight: '1.5',
          fontWeight: { _: '400', '@dark': '300' },
        },
      },
    });

    const tokens = getGlobalConfigTokens();
    expect(tokens!['$t2-font-weight']).toEqual({
      _: '400',
      '@dark': '300',
    });
  });

  it('should let plugin tokens override plugin preset-generated tokens', () => {
    configure({
      plugins: [
        {
          name: 'test-plugin',
          presets: {
            t1: { fontSize: '20px', lineHeight: '1.5', fontWeight: '400' },
          },
          tokens: {
            '$t1-font-weight': '500',
          },
        },
      ],
    });

    const tokens = getGlobalConfigTokens();
    expect(tokens!['$t1-font-size']).toBe('20px');
    expect(tokens!['$t1-font-weight']).toBe('500');
  });

  it('should ignore empty presets object', () => {
    configure({ presets: {} });

    expect(getGlobalConfigTokens()).toBeNull();
  });
});

describe('configure() globalStyles', () => {
  beforeEach(() => {
    resetConfig();
  });

  afterEach(() => {
    resetConfig();
  });

  it('should store global styles for a single selector', () => {
    configure({
      globalStyles: {
        body: {
          color: 'red',
          padding: '2x',
        },
      },
    });

    const styles = getGlobalStyles();
    expect(styles).toBeDefined();
    expect(styles!.body.color).toBe('red');
    expect(styles!.body.padding).toBe('2x');
  });

  it('should merge plugin globalStyles with config globalStyles per selector', () => {
    configure({
      plugins: [
        {
          name: 'test-plugin',
          globalStyles: {
            body: {
              color: 'blue',
              margin: 0,
            },
          },
        },
      ],
      globalStyles: {
        body: {
          color: 'red',
          padding: '2x',
        },
      },
    });

    const styles = getGlobalStyles();
    expect(styles).toBeDefined();
    expect(styles!.body.color).toBe('red');
    expect(styles!.body.padding).toBe('2x');
    expect(styles!.body.margin).toBe(0);
  });

  it('should support multiple selectors in one call', () => {
    configure({
      globalStyles: {
        body: { color: 'red' },
        html: { overflow: 'hidden' },
      },
    });

    const styles = getGlobalStyles();
    expect(styles).toBeDefined();
    expect(styles!.body.color).toBe('red');
    expect(styles!.html.overflow).toBe('hidden');
  });

  it('should return null when no globalStyles configured', () => {
    configure({});

    const styles = getGlobalStyles();
    expect(styles).toBeNull();
  });

  it('should ignore empty globalStyles object', () => {
    configure({ globalStyles: {} });

    expect(getGlobalStyles()).toBeNull();
  });

  it('should work with preset reference when presets defined in same configure call', () => {
    configure({
      presets: {
        t2: { fontSize: '16px', lineHeight: '1.5', fontWeight: '400' },
      },
      globalStyles: {
        body: {
          preset: 't2',
          margin: 0,
        },
      },
    });

    const tokens = getGlobalConfigTokens();
    expect(tokens).toBeDefined();
    expect(tokens!['$t2-font-size']).toBe('16px');
    expect(tokens!['$t2-line-height']).toBe('1.5');
    expect(tokens!['$t2-font-weight']).toBe('400');

    const styles = getGlobalStyles();
    expect(styles).toBeDefined();
    expect(styles!.body.preset).toBe('t2');
    expect(styles!.body.margin).toBe(0);
  });
});

describe.each([
  ['a component', (styles: Styles) => computeStyles(styles)],
  ['a global style', (styles: Styles) => emitGlobalStyles('.turn', styles)],
])('the first style is %s with keyframes', (_, write) => {
  const styles = {
    animation: 'turn 1s',
    '@keyframes': { turn: { to: { '$first-turn': '360deg' } } },
  };

  beforeEach(() => {
    resetConfig();
  });

  afterEach(() => {
    destroy();
    resetConfig();
  });

  it('writes the types of configure({ properties }) first', () => {
    configure({
      properties: {
        '$first-turn': {
          syntax: '<angle>',
          inherits: false,
          initialValue: '45deg',
        },
      },
    });
    write(styles);

    const root = getComputedStyle(document.documentElement);
    expect(root.getPropertyValue('--first-turn')).toBe('45deg');
  });

  it('needs no configure()', () => {
    write(styles);

    expect(getCSSText()).toContain('@keyframes turn');
  });
});

describe('configure() namePrefix', () => {
  beforeEach(() => {
    resetConfig();
  });

  afterEach(() => {
    resetConfig();
  });

  it('defaults to "t" when not configured', () => {
    expect(getNamePrefix()).toBe('t');
  });

  it('reflects the configured value via getNamePrefix()', () => {
    configure({ namePrefix: 'mb' });
    expect(getNamePrefix()).toBe('mb');
  });

  it('accepts prefixes ending with a separator', () => {
    configure({ namePrefix: 'myapp-' });
    expect(getNamePrefix()).toBe('myapp-');
  });

  it('accepts a leading underscore', () => {
    configure({ namePrefix: '_app' });
    expect(getNamePrefix()).toBe('_app');
  });

  it('rejects an empty prefix', () => {
    expect(() => configure({ namePrefix: '' })).toThrow(/namePrefix/);
  });

  it('rejects a prefix starting with a digit', () => {
    expect(() => configure({ namePrefix: '1foo' })).toThrow(/namePrefix/);
  });

  it('rejects a prefix containing whitespace', () => {
    expect(() => configure({ namePrefix: 'my app' })).toThrow(/namePrefix/);
  });

  it('rejects a non-string prefix', () => {
    expect(() => configure({ namePrefix: 42 as unknown as string })).toThrow(
      /namePrefix/,
    );
  });

  it('rejects a prefix longer than 32 characters', () => {
    expect(() => configure({ namePrefix: 'a'.repeat(33) })).toThrow(
      /namePrefix/,
    );
  });
});

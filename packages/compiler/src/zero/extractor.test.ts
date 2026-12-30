import { computeStylesWith } from '@tastyle/core/src/compute-styles';
import { configure, resetConfig } from '@tastyle/core/src/config';
import { createServerStyleCollector } from '@tastyle/core/src/ssr/collector';

import {
  extractCounterStyleFromStyles,
  extractFunctionsFromStyles,
  extractKeyframesFromStyles,
  extractPropertiesFromStyles,
  extractStylesForSelector,
  extractStylesWithChunks,
  setExtractorNamePrefix,
} from './extractor';

describe('extractStylesWithChunks', () => {
  it('scopes every branch of nested selector lists in both extraction modes', () => {
    // eslint-disable-next-line tasty/no-nested-selector -- raw selectors are the regression under test
    const styles = { '& > .first, & > .second': { order: 7 } };
    const selectorCSS = extractStylesForSelector('.probe', styles).css;
    expect(selectorCSS).toContain('.probe > .first');
    expect(selectorCSS).toContain('.probe > .second');

    const [chunk] = extractStylesWithChunks(styles);
    expect(chunk.css).toContain(
      `.${chunk.className}.${chunk.className} > .first`,
    );
    expect(chunk.css).toContain(
      `.${chunk.className}.${chunk.className} > .second`,
    );
    expect(selectorCSS + chunk.css).not.toContain('&');
  });

  it.each([
    ['normal', 'normal'],
    ['oblique 10deg', 'oblique 10deg'],
    ['$text-font-style', 'var(--text-font-style)'],
  ])('preserves fontStyle=%s over an italic preset', (fontStyle, expected) => {
    const styles = { preset: 't3 / italic', fontStyle };
    const outputs = [
      extractStylesForSelector('.probe', styles).css,
      extractStylesWithChunks(styles)
        .map((chunk) => chunk.css)
        .join('\n'),
    ];

    for (const css of outputs) {
      expect(css).toContain(`font-style: ${expected};`);
      expect(css).not.toContain('font-style: italic;');
    }
  });

  it.each([
    [{ marginInline: 'auto', marginTop: '2x' }, 'margin-inline: auto;'],
    [
      { borderTopLeftRadius: '0', radius: { _: '1r', hovered: '2r' } },
      'border-top-left-radius: 0;',
    ],
  ])('writes a plain property last in both modes: %o', (styles, last) => {
    const outputs = [
      extractStylesForSelector('.probe', styles).css,
      ...extractStylesWithChunks(styles).map((chunk) => chunk.css),
    ];

    expect(outputs).toHaveLength(2);
    for (const css of outputs) {
      expect(css.trimEnd().endsWith(`${last} }`)).toBe(true);
    }
  });

  it('preserves nested at-rule support functions in selector and chunk output', () => {
    const styles = {
      order: {
        __: 1,
        '@supports(at-rule(@scope)) & @supports(display: grid)': 2,
        '!@supports(at-rule(@scope))': 3,
      },
    };
    const outputs = [
      extractStylesForSelector('.probe', styles).css,
      extractStylesWithChunks(styles)
        .map((chunk) => chunk.css)
        .join('\n'),
    ];

    for (const css of outputs) {
      expect(css).toContain('order: 1;');
      expect(css).toContain('@supports (at-rule(@scope)) and (display: grid)');
      expect(css).toContain('order: 2;');
      expect(css).toContain('@supports (not (at-rule(@scope)))');
      expect(css).toContain('order: 3;');
    }
  });

  it.each([
    ['overscrollBehavior', 'overscroll-behavior'],
    ['overscrollBehaviorBlock', 'overscroll-behavior-block'],
    ['overscrollBehaviorInline', 'overscroll-behavior-inline'],
    ['overscrollBehaviorX', 'overscroll-behavior-x'],
    ['overscrollBehaviorY', 'overscroll-behavior-y'],
  ])('extracts chain feature queries for %s', (property, cssProperty) => {
    const styles = {
      [property]: { __: 'auto', [`@supports(${cssProperty}: chain)`]: 'chain' },
    };
    const outputs = [
      extractStylesForSelector('.probe', styles).css,
      extractStylesWithChunks(styles)
        .map((chunk) => chunk.css)
        .join('\n'),
    ];

    for (const css of outputs) {
      expect(css).toContain(`${cssProperty}: auto;`);
      expect(css).toContain(`@supports (${cssProperty}: chain)`);
      expect(css).toContain(`${cssProperty}: chain;`);
    }
  });

  it('should generate deterministic className from content', () => {
    const styles = { display: 'block', color: 'red' };
    const chunks1 = extractStylesWithChunks(styles);
    const chunks2 = extractStylesWithChunks(styles);

    expect(chunks1).toEqual(chunks2);
    expect(chunks1[0].className).toMatch(/^ts[a-f0-9]{8}$/);
  });

  it('should generate same className for same styles', () => {
    const styles1 = { display: 'block', color: 'red' };
    const styles2 = { display: 'block', color: 'red' };

    const chunks1 = extractStylesWithChunks(styles1);
    const chunks2 = extractStylesWithChunks(styles2);

    expect(chunks1[0].className).toBe(chunks2[0].className);
    expect(chunks1[0].css).toBe(chunks2[0].css);
  });

  it('should generate different className for different styles', () => {
    const styles1 = { display: 'block' };
    const styles2 = { display: 'flex' };

    const chunks1 = extractStylesWithChunks(styles1);
    const chunks2 = extractStylesWithChunks(styles2);

    expect(chunks1[0].className).not.toBe(chunks2[0].className);
  });

  it('should generate different classNames for state maps in a different key order', () => {
    // Later keys win, so these style a checked, disabled element differently
    // and must not share a class (or one of them ships the other's CSS).
    const checkedWins = {
      padding: { _: '1x', disabled: '3x', checked: '2x' },
    };
    const disabledWins = {
      padding: { _: '1x', checked: '2x', disabled: '3x' },
    };

    const [first] = extractStylesWithChunks(checkedWins);
    const [second] = extractStylesWithChunks(disabledWins);

    expect(first.className).not.toBe(second.className);
    expect(first.css).not.toBe(
      second.css.replaceAll(second.className, first.className),
    );
  });
});

describe('extractFunctionsFromStyles', () => {
  afterEach(() => resetConfig());

  it('returns empty array when no functions', () => {
    expect(extractFunctionsFromStyles({ display: 'block' })).toEqual([]);
  });

  it('extracts local @function rules', () => {
    const results = extractFunctionsFromStyles({
      '@function': {
        $$negative: { args: ['$value'], result: '(-1 * $value)' },
      },
    });
    expect(results).toEqual([
      {
        name: '--negative',
        css: '@function --negative(--value) { result: calc(-1 * var(--value)); }',
      },
    ]);
  });

  it('merges global functions and lets local override on name conflict', () => {
    const results = extractFunctionsFromStyles(
      {
        '@function': {
          $$shared: { args: ['$x'], result: '(2 * $x)' },
        },
      },
      {
        $$global: { args: ['$x'], result: '$x' },
        $$shared: { args: ['$x'], result: '$x' },
      },
    );
    expect(results.map((r) => r.name)).toEqual(['--global', '--shared']);
    // Local definition wins for the shared name
    expect(results.find((r) => r.name === '--shared')!.css).toContain(
      'result: calc(2 * var(--x));',
    );
  });

  it('shares the configured function-polyfill state with zero extraction', () => {
    const styles = {
      '@function': {
        $$negative: { args: ['$value'], result: '(-1 * $value)' },
      },
    };

    configure({ polyfills: { functions: true } });
    expect(extractFunctionsFromStyles(styles)).toEqual([]);

    resetConfig();
    expect(extractFunctionsFromStyles(styles)).toHaveLength(1);
  });
});

describe('extractCounterStyleFromStyles', () => {
  it('returns empty array when no counter styles', () => {
    expect(extractCounterStyleFromStyles({ display: 'block' })).toEqual([]);
  });

  it('merges global counter styles and lets local override on name conflict', () => {
    const results = extractCounterStyleFromStyles(
      {
        '@counter-style': {
          shared: { system: 'cyclic', symbols: '"L"' },
        },
      },
      {
        global: { system: 'cyclic', symbols: '"G"' },
        shared: { system: 'cyclic', symbols: '"X"' },
      },
    );
    expect(results.map((r) => r.name)).toEqual(['global', 'shared']);
    // Local definition wins for the shared name
    expect(results.find((r) => r.name === 'shared')!.css).toContain('"L"');
  });
});

describe('extractKeyframesFromStyles', () => {
  it('should return empty result when no animations used', () => {
    const styles = { display: 'block' };
    const result = extractKeyframesFromStyles(styles);

    expect(result.keyframes).toEqual([]);
    expect(result.nameMap.size).toBe(0);
  });

  it('should extract and hash keyframes names', () => {
    const styles = {
      animation: 'fadeIn 1s',
      '@keyframes': {
        fadeIn: { from: { opacity: 0 }, to: { opacity: 1 } },
      },
    };
    const result = extractKeyframesFromStyles(styles);

    expect(result.keyframes).toHaveLength(1);
    // Default zero-runtime prefix is 'ts', keyframe discriminator is 'kf'
    expect(result.keyframes[0].name).toMatch(/^tskf[a-f0-9]{8}$/);
    expect(result.nameMap.get('fadeIn')).toBe(result.keyframes[0].name);
  });

  it('should tell a name from the same keyword in the shorthand', () => {
    const { css } = extractStylesForSelector('.t', {
      animation: 'spin 1s infinite',
      Icon: { animationName: 'infinite' },
      '@keyframes': { infinite: { from: { opacity: 0 } } },
    });
    const [, name] = css.match(/@keyframes (\S+)/) ?? [];

    expect(css).toContain('animation: spin 1s infinite;');
    expect(css).toContain(`animation-name: ${name};`);
  });

  it('should deduplicate keyframes with same content but different names', () => {
    const styles = {
      animation: 'fadeIn 1s, appear 2s',
      '@keyframes': {
        fadeIn: { from: { opacity: 0 }, to: { opacity: 1 } },
        appear: { from: { opacity: 0 }, to: { opacity: 1 } }, // Same content
      },
    };
    const result = extractKeyframesFromStyles(styles);

    // Only one keyframe should be emitted
    expect(result.keyframes).toHaveLength(1);

    // Both names should map to the same hashed name
    expect(result.nameMap.get('fadeIn')).toBe(result.nameMap.get('appear'));
  });

  it('should generate same hash for same content across different calls', () => {
    const styles1 = {
      animation: 'fadeIn 1s',
      '@keyframes': {
        fadeIn: { from: { opacity: 0 }, to: { opacity: 1 } },
      },
    };
    const styles2 = {
      animation: 'appear 1s',
      '@keyframes': {
        appear: { from: { opacity: 0 }, to: { opacity: 1 } }, // Same content, different name
      },
    };

    const result1 = extractKeyframesFromStyles(styles1);
    const result2 = extractKeyframesFromStyles(styles2);

    // Same hash-based name since content is identical
    expect(result1.keyframes[0].name).toBe(result2.keyframes[0].name);
    expect(result1.keyframes[0].css).toBe(result2.keyframes[0].css);
  });

  it('should generate different hashes for different content', () => {
    const styles1 = {
      animation: 'fadeIn 1s',
      '@keyframes': {
        fadeIn: { from: { opacity: 0 }, to: { opacity: 1 } },
      },
    };
    const styles2 = {
      animation: 'slideIn 1s',
      '@keyframes': {
        slideIn: {
          from: { transform: 'translateX(-100%)' },
          to: { transform: 'translateX(0)' },
        },
      },
    };

    const result1 = extractKeyframesFromStyles(styles1);
    const result2 = extractKeyframesFromStyles(styles2);

    expect(result1.keyframes[0].name).not.toBe(result2.keyframes[0].name);
  });

  it('should use global keyframes when local not defined', () => {
    const styles = { animation: 'fadeIn 1s' };
    const globalKeyframes = {
      fadeIn: { from: { opacity: 0 }, to: { opacity: 1 } },
    };

    const result = extractKeyframesFromStyles(styles, globalKeyframes);

    expect(result.keyframes).toHaveLength(1);
    expect(result.nameMap.get('fadeIn')).toBe(result.keyframes[0].name);
  });

  it('should prefer local keyframes over global', () => {
    const styles = {
      animation: 'fadeIn 1s',
      '@keyframes': {
        fadeIn: { from: { opacity: 0 }, to: { opacity: 0.5 } }, // Different from global
      },
    };
    const globalKeyframes = {
      fadeIn: { from: { opacity: 0 }, to: { opacity: 1 } },
    };

    const result = extractKeyframesFromStyles(styles, globalKeyframes);

    // Should use local definition
    expect(result.keyframes[0].css).toContain('opacity: 0.5');
    expect(result.keyframes[0].css).not.toContain('opacity: 1');
  });
});

describe('CSSWriter deduplication', () => {
  it('should deduplicate identical styles from different elements', () => {
    // Simulate two elements with identical styles
    const styles1 = { display: 'block', color: 'red' };
    const styles2 = { display: 'block', color: 'red' };

    const chunks1 = extractStylesWithChunks(styles1);
    const chunks2 = extractStylesWithChunks(styles2);

    // Same className means CSSWriter will deduplicate
    expect(chunks1[0].className).toBe(chunks2[0].className);
    expect(chunks1[0].css).toBe(chunks2[0].css);
  });

  it('should deduplicate identical keyframes from different elements', () => {
    const styles1 = {
      animation: 'fadeIn 1s',
      '@keyframes': {
        fadeIn: { from: { opacity: 0 }, to: { opacity: 1 } },
      },
    };
    const styles2 = {
      animation: 'appear 1s',
      '@keyframes': {
        appear: { from: { opacity: 0 }, to: { opacity: 1 } }, // Same content
      },
    };

    const result1 = extractKeyframesFromStyles(styles1);
    const result2 = extractKeyframesFromStyles(styles2);

    // Same CSS content means CSSWriter will deduplicate
    expect(result1.keyframes[0].css).toBe(result2.keyframes[0].css);
  });
});

describe('extractPropertiesFromStyles', () => {
  it('should extract @property for custom properties in styles', () => {
    const styles = {
      '$pulse-scale': 1 as unknown as string,
      transform: 'scale($pulse-scale)',
    };

    const properties = extractPropertiesFromStyles(styles);

    const scaleRule = properties.find((p) => p.name === '--pulse-scale');
    expect(scaleRule).toBeDefined();
    expect(scaleRule!.css).toContain('syntax: "<number>"');
    expect(scaleRule!.css).toContain('inherits: true');
    expect(scaleRule!.css).toContain('initial-value: 0');
  });

  it('should return empty when autoPropertyTypes is false', () => {
    const styles = {
      '$pulse-scale': 1 as unknown as string,
      transform: 'scale($pulse-scale)',
    };

    const properties = extractPropertiesFromStyles(styles, {
      autoPropertyTypes: false,
    });
    expect(properties).toEqual([]);
  });

  it('writes a defined property as it is defined, also without inference', () => {
    const styles = {
      '$pulse-scale': 1 as unknown as string,
      transform: 'scale($pulse-scale)',
      '@property': {
        '$pulse-scale': {
          syntax: '<number>',
          inherits: false,
          initialValue: '1',
        },
        '#pulse': { syntax: '<color>', initialValue: 'red' },
      },
    };
    const defined = [
      {
        name: '--pulse-scale',
        css: '@property --pulse-scale { syntax: "<number>"; inherits: false; initial-value: 1; }',
      },
      {
        name: '--pulse-color',
        css: '@property --pulse-color { syntax: "<color>"; inherits: true; initial-value: red; }',
      },
    ];

    expect(extractPropertiesFromStyles(styles)).toEqual(defined);
    expect(
      extractPropertiesFromStyles(styles, { autoPropertyTypes: false }),
    ).toEqual(defined);
    // The configuration has a rule for it already.
    expect(
      extractPropertiesFromStyles(styles, {
        configured: {
          properties: new Map([['--pulse-scale', '']]),
          types: new Map([['--pulse-color', '']]),
        },
      }),
    ).toEqual([defined[1]]);
  });

  it('should extract from keyframe declarations', () => {
    const styles = {
      animation: 'pulse 1s',
      '@keyframes': {
        pulse: {
          from: { '--pulse-scale': '0.9' },
          to: { '--pulse-scale': '1.1' },
        },
      },
    };

    const properties = extractPropertiesFromStyles(styles);

    const scaleRule = properties.find((p) => p.name === '--pulse-scale');
    expect(scaleRule).toBeDefined();
    expect(scaleRule!.css).toContain('syntax: "<number>"');
  });

  it.each([undefined, '.page'])(
    'gives a reference the type that the keyframes show, for %s',
    (selector) => {
      const properties = extractPropertiesFromStyles(
        {
          animation: 'spin 1s',
          $lean: '$turn',
          '@keyframes': { spin: { to: { $turn: '1turn' } } },
        },
        undefined,
        selector,
      );

      expect(properties.map(({ name }) => name)).toEqual(['--turn', '--lean']);
    },
  );

  it('keeps the type that the configuration shows', () => {
    const configured = {
      definitions: new Map(),
      properties: new Map(),
      types: new Map([['--turn', '']]),
    };

    expect(
      extractPropertiesFromStyles({ $turn: '30px' }, { configured }),
    ).toEqual([]);
  });

  it('removes the type of a value that depends on the element', () => {
    const untyped = '@property --turn { syntax: "*"; inherits: true; }';
    const extract = ($turn: string, css: string) =>
      extractPropertiesFromStyles(
        { $turn },
        {
          configured: {
            definitions: new Map(),
            properties: new Map(),
            types: new Map([['--turn', css]]),
          },
        },
      );

    expect(extract('1em', '')).toEqual([
      { name: '--turn', css: `@layer tastyle { ${untyped} }` },
    ]);
    expect(extract('1em', untyped)).toEqual([]);
    expect(extract('1px', untyped)).toEqual([]);
  });

  it.each([undefined, '.page'])(
    'reads a sub-element as another element, with the selector %s',
    (selector) => {
      const styles = {
        $turn: '1turn',
        Icon: { $lean: '$turn' },
        Label: { $tilt: '$lift', $lift: '2px' },
      };
      const names = extractPropertiesFromStyles(styles, undefined, selector);

      expect(names.map(({ name }) => name).sort()).toEqual([
        '--lift',
        '--tilt',
        '--turn',
      ]);
    },
  );

  it('reads the keyframes that the styles animate, before their values', () => {
    const grow = { to: { $size: '30px' } };
    const keyframes = { spin: { to: { $turn: '1turn' } }, unused: grow };

    const properties = extractPropertiesFromStyles(
      { animation: 'spin 1s', $turn: '30px', '@keyframes': { grow } },
      { keyframes },
    );

    expect(properties).toEqual([
      {
        name: '--turn',
        css: '@layer tastyle.types { @property --turn { syntax: "<angle>"; inherits: true; initial-value: 0deg; } }',
      },
    ]);
  });
});

describe('extractPropertiesFromStyles with keyframe tokens', () => {
  it('infers types for the custom properties keyframe steps set', () => {
    const properties = extractPropertiesFromStyles({
      animation: 'spin 1s',
      '@keyframes': {
        spin: {
          from: { $angle: '0deg', '#glow': '#red' },
          to: { $angle: '360deg' },
        },
      },
    });

    expect(properties.map((p) => p.css)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('@property --angle { syntax: "<angle>";'),
        expect.stringContaining('@property --glow-color { syntax: "<color>";'),
      ]),
    );
  });
});

describe('extractor namePrefix', () => {
  afterEach(() => {
    // Reset to default zero-runtime prefix between tests so other suites
    // see the documented default.
    setExtractorNamePrefix('ts');
  });

  it('defaults to "ts" so static classes do not collide with runtime', () => {
    const chunks = extractStylesWithChunks({ display: 'block' });
    expect(chunks[0].className).toMatch(/^ts[a-f0-9]{8}$/);
  });

  it('honors a custom prefix for both class and keyframe names', () => {
    setExtractorNamePrefix('mb');

    const chunks = extractStylesWithChunks({ display: 'block' });
    expect(chunks[0].className).toMatch(/^mb[a-f0-9]{8}$/);

    const result = extractKeyframesFromStyles({
      animation: 'fadeIn 1s',
      '@keyframes': {
        fadeIn: { from: { opacity: 0 }, to: { opacity: 1 } },
      },
    });
    expect(result.keyframes[0].name).toMatch(/^mbkf[a-f0-9]{8}$/);
  });

  it('rejects an invalid prefix', () => {
    expect(() => setExtractorNamePrefix('1bad')).toThrow(/namePrefix/);
  });
});

// In a component inside of the same one, `Icon` gets the rules for the states of
// both. They have one specificity, so their order decides.
it('orders the rules of a class as the server does', () => {
  const styles = {
    Icon: {
      opacity: { _: '1', disabled: '.4' },
      order: { _: '1', disabled: '2', hovered: '3' },
      zIndex: { _: '1', hovered: '2', disabled: '3' },
    },
  };
  const [chunk] = extractStylesWithChunks(styles);
  const collector = createServerStyleCollector();
  const { className } = computeStylesWith(styles, undefined, {
    getCollector: () => collector,
  });

  expect(collector.getCSS()).toContain(
    chunk.css.replaceAll(chunk.className, className),
  );
});

it('wraps @starting values of a class in @starting-style', () => {
  const css = extractStylesWithChunks({
    opacity: { _: 1, '@starting': 0 },
  }).map((chunk) => chunk.css);

  expect(css).toHaveLength(1);
  expect(css[0]).toMatch(
    /^\.(\S+) \{ opacity: 1; \}\n\.\1 \{ @starting-style \{ opacity: 0; \} \}$/,
  );
});

describe('extractStylesForSelector', () => {
  it('wraps @starting values in @starting-style', () => {
    const { css } = extractStylesForSelector('.toast', {
      opacity: { _: 1, '@starting': 0 },
      transition: 'opacity 0.2s',
    });

    expect(css).toBe(
      '.toast { opacity: 1; transition: opacity 0.2s; }\n\n' +
        '.toast { @starting-style { opacity: 0; } }',
    );
  });

  it('emits local @keyframes under the name the animation is rewritten to', () => {
    const { css } = extractStylesForSelector('.spinner', {
      animation: 'spin 1s linear infinite',
      '@keyframes': {
        spin: {
          from: { transform: 'rotate(0deg)' },
          to: { transform: 'rotate(360deg)' },
        },
      },
    });

    const name = /@keyframes (\S+)/.exec(css)?.[1];
    expect(name).toMatch(/^tskf[a-f0-9]{8}$/);
    expect(css).toBe(
      `@keyframes ${name} { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }\n\n` +
        `.spinner { animation: ${name} 1s linear infinite; }`,
    );
  });

  it('leaves animations without a local definition alone', () => {
    const { css } = extractStylesForSelector('.spinner', {
      animation: 'spin 1s linear infinite',
    });

    expect(css).toBe('.spinner { animation: spin 1s linear infinite; }');
  });

  it('leaves custom properties named like animation alone', () => {
    const { css } = extractStylesForSelector('.spinner', {
      '$my-animation': 'spin',
      animation: 'spin 1s',
      '@keyframes': { spin: { to: { opacity: 0 } } },
    });

    expect(css).toContain('--my-animation: spin;');
    expect(css).toMatch(/[^-]animation: tskf[a-f0-9]{8} 1s;/);
  });

  it('leaves selectors that contain animation: alone', () => {
    const { css } = extractStylesForSelector('.animation', {
      animation: { _: 'spin 1s', ':hover': 'spin 2s' },
      '@keyframes': { spin: { to: { opacity: 0 } } },
    });

    expect(css).toMatch(
      /\.animation:where\(:not\(:hover\)\) \{ animation: tskf[a-f0-9]{8} 1s; \}/,
    );
    expect(css).toMatch(
      /\.animation:where\(:hover\) \{ animation: tskf[a-f0-9]{8} 2s; \}/,
    );
  });

  it('renames camelCase names and names after a stepped timing function', () => {
    const { css } = extractStylesForSelector('.loader', {
      animation: 'fadeIn 1s, 2s steps(4, end) spin',
      '@keyframes': {
        fadeIn: { from: { opacity: 0 }, to: { opacity: 1 } },
        spin: { to: { opacity: 0 } },
      },
    });

    const names = [...css.matchAll(/@keyframes (tskf[a-f0-9]{8})/g)].map(
      (m) => m[1],
    );
    expect(names).toHaveLength(2);
    expect(css).toContain(
      `.loader { animation: ${names[0]} 1s, 2s steps(4, end) ${names[1]}; }`,
    );
  });

  it('only renames whole animation names', () => {
    const { css } = extractStylesForSelector('.spinner', {
      animation: 'spin 1s, spin-fast 2s',
      '@keyframes': { spin: { to: { opacity: 0 } } },
    });

    expect(css).toMatch(/animation: tskf[a-f0-9]{8} 1s, spin-fast 2s;/);
  });

  it('gives every item of a selector list the states and sub-elements', () => {
    const { css } = extractStylesForSelector('.card, .panel', {
      fill: { _: '#white', selected: '#blue' },
      Icon: { color: '#red' },
    });

    expect(css).toContain(
      '.card [data-element="Icon"], .panel [data-element="Icon"] {',
    );
    expect(css).toContain(
      '.card:where([data-selected]), .panel:where([data-selected]) {',
    );
    expect(css).not.toMatch(/(?:^|\n)\.card, /);
  });

  it('joins root states to a :root selector', () => {
    const { css } = extractStylesForSelector(':root', {
      '#accent': { _: '#06f', '@root(scheme=dark)': '#49f' },
    });

    expect(css).toBe(
      ':root:where(:not([data-scheme="dark"])) { --accent-color: #06f; }\n\n' +
        ':root:where([data-scheme="dark"]) { --accent-color: #49f; }',
    );
  });
});

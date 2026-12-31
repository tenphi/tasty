import { freshTasty } from './test/fresh-tasty';

describe('inspectConfig', () => {
  it('reports the defaults before configure()', async () => {
    const t = await freshTasty();
    const config = t.inspectConfig();

    expect(config.tokens).toEqual({});
    expect(config.presets).toEqual([]);
    expect(config.recipes).toEqual({});
    expect(config.keyframes).toEqual({});
    expect(config.fontFaces).toEqual({});
    expect(config.counterStyles).toEqual({});
    expect(config.cssFunctions).toEqual({});
    expect(config.states).toEqual({});
    expect(config.customUnits).toEqual([]);
    expect(config.units).toMatchObject({ x: '8px', r: '6px' });
    expect(config.replaceTokens).toEqual({ '#clear': 'transparent' });
    expect(config.namePrefix).toBe('t');
    expect(Object.keys(config.properties)).toEqual(
      expect.arrayContaining(['#white', '#current', '$gap', '$radius']),
    );
  });

  it('reports what configure() and its plugins define', async () => {
    const t = await freshTasty();
    t.configure({
      states: { '@mobile': '@media(w < 768px)' },
      units: { cols: 'calc(100% / 12)' },
      tokens: {
        '#primary': { _: '#7a4cff', '@dark': '#a78bfa' },
        '$sidebar-width': '280px',
      },
      replaceTokens: { '$card-padding': '4x' },
      presets: { h1: { fontSize: '32px', lineHeight: '1.2' } },
      recipes: { card: { padding: '4x', fill: '#surface' } },
      keyframes: { spin: { to: { rotate: '360deg' } } },
      properties: { $angle: { syntax: '<angle>', initialValue: '0deg' } },
      functions: {
        double: (groups) => `calc(2 * ${groups[0].output})`,
        $$half: { args: ['$value'], result: '($value / 2)' },
      },
      fontFaces: { Brand: { src: 'url(/brand.woff2)' } },
      counterStyles: { dash: { system: 'cyclic', symbols: '"-"' } },
      globalStyles: { body: { margin: 0 } },
      baseStyleProps: ['radius'],
      namePrefix: 'ds',
      plugins: [{ name: 'brand', tokens: { '#brand': '#ff0066' } }],
    });

    const config = t.inspectConfig();

    expect(config.tokens).toMatchObject({
      '#primary': { _: '#7a4cff', '@dark': '#a78bfa' },
      '$sidebar-width': '280px',
      '#brand': '#ff0066',
      '$h1-font-size': '32px',
    });
    expect(config.presets).toEqual(['h1']);
    expect(config.replaceTokens).toMatchObject({ '$card-padding': '4x' });
    expect(config.recipes).toEqual({
      card: { padding: '4x', fill: '#surface' },
    });
    expect(config.states).toEqual({ '@mobile': '@media(w < 768px)' });
    expect(config.units.cols).toBe('calc(100% / 12)');
    expect(config.customUnits).toEqual(['cols']);
    expect(config.functions).toContain('double');
    expect(Object.keys(config.cssFunctions)).toEqual(['$$half']);
    expect(Object.keys(config.keyframes)).toEqual(['spin']);
    expect(Object.keys(config.fontFaces)).toEqual(['Brand']);
    expect(Object.keys(config.counterStyles)).toEqual(['dash']);
    expect(config.globalStyles).toEqual({ body: { margin: 0 } });
    expect(config.properties).toMatchObject({
      $angle: { syntax: '<angle>' },
      '#white': expect.any(Object),
    });
    expect(config.baseStyleProps).toEqual(['radius']);
    expect(config.namePrefix).toBe('ds');
  });

  it('merges tokens across configure() calls, as the engine does', async () => {
    const t = await freshTasty();
    t.configure({ tokens: { '#primary': '#7a4cff' } });
    t.configure({ tokens: { '#surface': '#fff' } });

    expect(Object.keys(t.inspectConfig().tokens)).toEqual([
      '#primary',
      '#surface',
    ]);
  });

  it('returns copies, and locks nothing', async () => {
    const t = await freshTasty();
    t.configure({ recipes: { card: { padding: '4x' } } });

    const config = t.inspectConfig();
    config.recipes.extra = { padding: '1x' };
    config.tokens['#hacked'] = 'red';

    expect(Object.keys(t.inspectConfig().recipes)).toEqual(['card']);
    expect(t.inspectConfig().tokens).toEqual({});
  });

  // Reading a configuration in a setup file must not end it. The first read
  // also creates the parser, which has to take units and functions later.
  it('leaves the configuration open, and no styles generated', async () => {
    const t = await freshTasty();
    const { hasStylesGenerated } = await import('./config-state');

    t.inspectConfig();
    t.configure({
      namePrefix: 'ds',
      states: { '@mobile': '@media(w < 768px)' },
      units: { cols: 'calc(100% / 12)' },
      functions: { double: (groups) => `calc(2 * ${groups[0].output})` },
    });

    expect(t.inspectConfig()).toMatchObject({
      namePrefix: 'ds',
      states: { '@mobile': '@media(w < 768px)' },
      customUnits: ['cols'],
      functions: expect.arrayContaining(['double']),
    });
    expect(t.parseStyle('double(1cols)').output).toBe(
      'calc(2 * calc(100% / 12))',
    );
    expect(hasStylesGenerated()).toBe(false);
  });

  // Nothing else public reads these records.
  it('gives the full definitions, before anything renders', async () => {
    const t = await freshTasty();
    const definitions = {
      recipes: { card: { padding: '4x' } },
      states: { '@mobile': '@media(w < 768px)' },
      replaceTokens: { '$card-padding': '4x' },
      keyframes: { spin: { to: { rotate: '360deg' } } },
      fontFaces: { Brand: { src: 'url("/brand.woff2")', fontWeight: 400 } },
      counterStyles: { dash: { system: 'cyclic', symbols: '"-"' } },
    };
    const $$twice = { args: ['$value'], result: '(2 * $value)' };
    t.configure({ ...definitions, functions: { $$twice } });

    expect(t.inspectConfig()).toMatchObject({
      ...definitions,
      cssFunctions: { $$twice },
    });
    const { hasStylesGenerated } = await import('./config-state');
    expect(hasStylesGenerated()).toBe(false);
  });

  it('copies nested records too', async () => {
    const t = await freshTasty();
    t.configure({
      tokens: { '#primary': { _: '#7a4cff', '@dark': '#a78bfa' } },
      recipes: { card: { padding: '4x', Title: { preset: 'h3' } } },
      properties: { $angle: { syntax: '<angle>', initialValue: '0deg' } },
    });

    const config = t.inspectConfig();
    (config.tokens['#primary'] as Record<string, string>)['@dark'] = 'red';
    (config.recipes.card.Title as Record<string, string>).preset = 'h1';
    config.properties.$angle.initialValue = '90deg';

    const again = t.inspectConfig();
    expect(again.tokens['#primary']).toEqual({
      _: '#7a4cff',
      '@dark': '#a78bfa',
    });
    expect(again.recipes.card.Title).toEqual({ preset: 'h3' });
    expect(again.properties.$angle.initialValue).toBe('0deg');
  });

  it('keeps a function unit as the function', async () => {
    const t = await freshTasty();
    const half = (n: number) => `${n / 2}px`;
    t.configure({ units: { hx: half } });

    expect(t.inspectConfig().units.hx).toBe(half);
    expect(typeof t.inspectConfig().units.sf).toBe('function');
  });
});

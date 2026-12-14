import type * as Core from './core';

/** A fresh copy of Tasty for every test, so configure() starts unlocked. */
async function freshTasty(): Promise<typeof Core> {
  vi.resetModules();
  const t = await import('./core');
  t.resetConfig();
  return t;
}

describe('inspectConfig', () => {
  it('reports the defaults before configure()', async () => {
    const t = await freshTasty();
    const config = t.inspectConfig();

    expect(config.tokens).toEqual({});
    expect(config.presets).toEqual([]);
    expect(config.recipes).toEqual({});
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
        '#primary': { '': '#7a4cff', '@dark': '#a78bfa' },
        '$sidebar-width': '280px',
      },
      replaceTokens: { '$card-padding': '4x' },
      presets: { h1: { fontSize: '32px', lineHeight: '1.2' } },
      recipes: { card: { padding: '4x', fill: '#surface' } },
      keyframes: { spin: { from: 'rotate: 0deg', to: 'rotate: 360deg' } },
      properties: { $angle: { syntax: '<angle>', initialValue: '0deg' } },
      functions: { double: (groups) => `calc(2 * ${groups[0].output})` },
      baseStyleProps: ['radius'],
      namePrefix: 'ds',
      plugins: [{ name: 'brand', tokens: { '#brand': '#ff0066' } }],
    });

    const config = t.inspectConfig();

    expect(config.tokens).toMatchObject({
      '#primary': { '': '#7a4cff', '@dark': '#a78bfa' },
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
    expect(Object.keys(config.keyframes)).toEqual(['spin']);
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
    expect(t.isConfigLocked()).toBe(false);
  });

  it('copies nested records too', async () => {
    const t = await freshTasty();
    t.configure({
      tokens: { '#primary': { '': '#7a4cff', '@dark': '#a78bfa' } },
      recipes: { card: { padding: '4x', Title: { preset: 'h3' } } },
      properties: { $angle: { syntax: '<angle>', initialValue: '0deg' } },
    });

    const config = t.inspectConfig();
    (config.tokens['#primary'] as Record<string, string>)['@dark'] = 'red';
    (config.recipes.card.Title as Record<string, string>).preset = 'h1';
    config.properties.$angle.initialValue = '90deg';

    const again = t.inspectConfig();
    expect(again.tokens['#primary']).toEqual({
      '': '#7a4cff',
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

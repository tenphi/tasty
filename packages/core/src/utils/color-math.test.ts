import { createHash } from 'node:crypto';

import {
  getNamedColorHex,
  okhslToSrgb,
  okhstToSrgb,
  srgbLinearToGamma,
  srgbToLinear,
  srgbToOkhsl,
  toTone,
  fromTone,
} from './color-math';

describe('getNamedColorHex', () => {
  it('returns the complete CSS named-color table with stable identity and order', () => {
    const colors = getNamedColorHex();

    expect(colors.size).toBe(148);
    expect([...colors.keys()].slice(0, 2)).toEqual([
      'aliceblue',
      'antiquewhite',
    ]);
    expect(colors.get('rebeccapurple')).toBe('#663399');
    expect(colors.get('yellowgreen')).toBe('#9acd32');
    expect(
      createHash('sha256')
        .update(JSON.stringify([...colors]))
        .digest('hex'),
    ).toBe('2949c59aab6154988afb83744b954bd58146a06ada4d53831e6720ee01f64d0c');
    expect(getNamedColorHex()).toBe(colors);
  });
});

// ============================================================================
// Gamma transfer functions
// ============================================================================

describe('srgbToLinear / srgbLinearToGamma', () => {
  it('round-trips values in [0, 1]', () => {
    for (const v of [0, 0.01, 0.04045, 0.1, 0.5, 0.9, 1]) {
      const linear = srgbToLinear(v);
      const back = srgbLinearToGamma(linear);
      expect(back).toBeCloseTo(v, 6);
    }
  });

  it('returns 0 for 0', () => {
    expect(srgbToLinear(0)).toBe(0);
    expect(srgbLinearToGamma(0)).toBe(0);
  });
});

// ============================================================================
// OKHST Tone Transfers
// ============================================================================

describe('OKHST tone transfers', () => {
  it('round-trips tone to lightness and back', () => {
    for (const t of [0, 10, 50, 90, 100]) {
      const l = fromTone(t);
      const back = toTone(l);
      expect(back).toBeCloseTo(t, 4);
    }
  });

  it('maps endpoints correctly', () => {
    expect(fromTone(0)).toBeCloseTo(0, 4);
    expect(fromTone(100)).toBeCloseTo(1, 4);
    expect(toTone(0)).toBeCloseTo(0, 4);
    expect(toTone(1)).toBeCloseTo(100, 4);
  });

  it('agrees with OKHSL on the gray axis when L = fromTone(T)', () => {
    for (const t of [0, 25, 50, 75, 100]) {
      const l = fromTone(t);
      const rgbFromHst = okhstToSrgb(180, 0, t / 100);
      const rgbFromHsl = okhslToSrgb(180, 0, l);
      expect(rgbFromHst[0]).toBeCloseTo(rgbFromHsl[0], 4);
      expect(rgbFromHst[1]).toBeCloseTo(rgbFromHsl[1], 4);
      expect(rgbFromHst[2]).toBeCloseTo(rgbFromHsl[2], 4);
    }
  });
});

// ============================================================================
// OKHSL <-> sRGB
// ============================================================================

describe('okhslToSrgb', () => {
  it('returns black for lightness 0', () => {
    const [r, g, b] = okhslToSrgb(0, 0, 0);
    expect(r).toBeCloseTo(0, 3);
    expect(g).toBeCloseTo(0, 3);
    expect(b).toBeCloseTo(0, 3);
  });

  it('returns white for lightness 1', () => {
    const [r, g, b] = okhslToSrgb(0, 0, 1);
    expect(r).toBeCloseTo(1, 3);
    expect(g).toBeCloseTo(1, 3);
    expect(b).toBeCloseTo(1, 3);
  });

  it('returns a value in [0,1] range', () => {
    const [r, g, b] = okhslToSrgb(240, 0.8, 0.5);
    expect(r).toBeGreaterThanOrEqual(0);
    expect(r).toBeLessThanOrEqual(1);
    expect(g).toBeGreaterThanOrEqual(0);
    expect(g).toBeLessThanOrEqual(1);
    expect(b).toBeGreaterThanOrEqual(0);
    expect(b).toBeLessThanOrEqual(1);
  });
});

describe('srgbToOkhsl', () => {
  it('returns L=0 for black', () => {
    const [_h, _s, l] = srgbToOkhsl([0, 0, 0]);
    expect(l).toBeCloseTo(0, 3);
  });

  it('returns L=1 for white', () => {
    const [_h, _s, l] = srgbToOkhsl([1, 1, 1]);
    expect(l).toBeCloseTo(1, 3);
  });
});

describe('OKHSL round-trip', () => {
  const testColors: [number, number, number][] = [
    [0.2, 0.3, 0.4],
    [0.9, 0.1, 0.1],
    [0.1, 0.9, 0.1],
    [0.1, 0.1, 0.9],
    [0.5, 0.5, 0.5],
    [0.8, 0.2, 0.6],
    [0.3, 0.7, 0.4],
  ];

  it.each(testColors)(
    'round-trips sRGB (%f, %f, %f) through OKHSL',
    (r, g, b) => {
      const okhsl = srgbToOkhsl([r, g, b]);
      const [r2, g2, b2] = okhslToSrgb(okhsl[0], okhsl[1], okhsl[2]);
      expect(r2).toBeCloseTo(r, 1);
      expect(g2).toBeCloseTo(g, 1);
      expect(b2).toBeCloseTo(b, 1);
    },
  );
});

// ============================================================================
// OKHSL green-region accuracy (verifies k4 sign fix)
// ============================================================================

describe('OKHSL green-region accuracy', () => {
  const greenHues: [number, number, number][] = [
    [120, 0.8, 0.5],
    [130, 0.9, 0.6],
    [140, 0.7, 0.4],
    [150, 0.6, 0.7],
    [100, 0.85, 0.55],
    [110, 0.95, 0.45],
  ];

  it.each(greenHues)(
    'round-trips OKHSL(%f, %f, %f) through sRGB with high precision',
    (h, s, l) => {
      const [r, g, b] = okhslToSrgb(h, s, l);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(1);
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(1);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(1);

      const [h2, s2, l2] = srgbToOkhsl([r, g, b]);
      const hDiff = Math.abs(h - h2);
      const hWrapped = hDiff > 180 ? 360 - hDiff : hDiff;
      expect(hWrapped).toBeLessThan(1);
      expect(s2).toBeCloseTo(s, 2);
      expect(l2).toBeCloseTo(l, 2);
    },
  );

  it('produces pure green close to sRGB (0, 1, 0)', () => {
    const rgb = okhslToSrgb(142, 1, 0.845);
    expect(rgb[0]).toBeLessThan(0.15);
    expect(rgb[1]).toBeGreaterThan(0.85);
    expect(rgb[2]).toBeLessThan(0.15);
  });
});

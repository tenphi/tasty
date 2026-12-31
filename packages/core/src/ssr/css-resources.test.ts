import { describe, expect, it } from 'vitest';

import { findUnsafeCSSResource } from './css-resources';

describe('findUnsafeCSSResource()', () => {
  it('reads a long word once', { timeout: 5000 }, () => {
    const css = `a { --data: ${'A'.repeat(40_000)}; background: url(a.png); }`;

    expect(findUnsafeCSSResource(css, false)).toEqual({
      url: 'a.png',
      rootRelative: false,
    });
  });

  it('reads an escaped quote as a part of a name', () => {
    const css = String.raw`.a\"b { background: url(a.png); }`;

    expect(findUnsafeCSSResource(css, false)?.url).toBe('a.png');
  });
});

import { overflowStyle } from './overflow';

describe('overflowStyle', () => {
  it('returns null with nothing to write', () => {
    expect(overflowStyle({})).toBeNull();
    expect(overflowStyle({ scrollbar: 'thin' })).toBeNull();
    expect(overflowStyle({ textOverflow: true })).toBeNull();
  });

  it('writes overflow as given', () => {
    expect(overflowStyle({ overflow: 'auto' })).toEqual({ overflow: 'auto' });
  });

  it('substitutes custom property references', () => {
    expect(overflowStyle({ overflow: '$mode' })).toEqual({
      overflow: 'var(--mode)',
    });
  });

  it('writes hidden when text overflow truncates', () => {
    for (const textOverflow of ['ellipsis', 'clip', 'ellipsis / 2']) {
      expect(overflowStyle({ textOverflow })).toEqual({ overflow: 'hidden' });
    }
  });

  it('a truncating text overflow wins over overflow and "always"', () => {
    expect(
      overflowStyle({
        textOverflow: 'ellipsis',
        overflow: 'auto',
        scrollbar: 'always',
      }),
    ).toEqual({ overflow: 'hidden' });
  });

  it('a text overflow reset keeps overflow', () => {
    expect(overflowStyle({ overflow: 'auto', textOverflow: true })).toEqual({
      overflow: 'auto',
    });
    expect(
      overflowStyle({ overflow: 'auto', textOverflow: 'initial' }),
    ).toEqual({ overflow: 'auto' });
  });

  it('writes scroll for scrollbar "always" without an overflow', () => {
    expect(overflowStyle({ scrollbar: 'always' })).toEqual({
      overflow: 'scroll',
    });
    expect(overflowStyle({ scrollbar: 'always #red #blue' })).toEqual({
      overflow: 'scroll',
    });
  });

  it('overflow wins over "always"', () => {
    expect(overflowStyle({ scrollbar: 'always', overflow: 'auto' })).toEqual({
      overflow: 'auto',
    });
  });

  it('"none" and CSS-wide keywords ask for no overflow', () => {
    expect(overflowStyle({ scrollbar: 'none always' })).toBeNull();
    expect(overflowStyle({ scrollbar: 'inherit' })).toBeNull();
  });
});

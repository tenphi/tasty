import { predefine } from '../styles/predefined';

import { categorizeStyleKeys } from './definitions';
import { CHUNK_NAMES, getStyleChunk } from './style-chunk-map';

/**
 * Chunks render and cache independently, and a chunk's cache key covers only
 * its own styles. A handler whose inputs straddle two chunks runs once per
 * chunk with a subset of them, and each run can emit the same CSS property from
 * a separate class — so which one applies comes down to rule order.
 */
describe('built-in chunk assignment', () => {
  it("keeps every built-in handler's inputs in one chunk", () => {
    const straddling: string[] = [];

    for (const handlers of Object.values(predefine())) {
      for (const handler of handlers) {
        const names = [...handler.handles, ...handler.reads];
        const chunks = new Set(names.map(getStyleChunk));

        if (chunks.size > 1) {
          straddling.push(names.join(', '));
        }
      }
    }

    expect([...new Set(straddling)]).toEqual([]);
  });

  it('renders `gap` and its longhands in one chunk', () => {
    // A longhand overrides its part of `gap`, so one handler call has to see
    // all three, along with the `display` and `flow` it reads.
    const chunks = categorizeStyleKeys({
      display: 'flex',
      flow: 'row',
      gap: '1x',
      rowGap: '2x',
      columnGap: '3x',
    });

    expect([...chunks.keys()]).toEqual([CHUNK_NAMES.DISPLAY]);
  });

  it('renders `fill` and `image` in one chunk', () => {
    // Both read `background`, and its declaration resets theirs, so the order
    // of the rules matters.
    const chunks = categorizeStyleKeys({
      fill: '#a',
      image: 'url(x.png)',
      backgroundColor: '#c',
      background: 'none',
    });

    expect([...chunks.keys()]).toEqual([CHUNK_NAMES.APPEARANCE]);
    expect(chunks.get(CHUNK_NAMES.APPEARANCE)!.sort()).toEqual([
      'background',
      'backgroundColor',
      'fill',
      'image',
    ]);
  });

  it.each(['all', 'grid'])('renders everything next to `%s` in one', (name) => {
    // They reset styles of several chunks.
    const chunks = categorizeStyleKeys({
      fill: '#a',
      flow: 'row',
      [name]: 'unset',
      Title: { fill: '#b' },
    });

    expect([...chunks.keys()]).toEqual([
      CHUNK_NAMES.MISC,
      CHUNK_NAMES.SUBCOMPONENTS,
    ]);
  });

  it.each([
    ['borderTopColor', CHUNK_NAMES.APPEARANCE],
    ['textDecorationThickness', CHUNK_NAMES.FONT],
    ['overflowX', CHUNK_NAMES.DISPLAY],
    ['-webkit-mask-image', CHUNK_NAMES.APPEARANCE],
    ['cursor', CHUNK_NAMES.MISC],
    // It starts with the letters of `fill`, but not with the word.
    ['filled', CHUNK_NAMES.MISC],
  ])('finds the chunk of `%s`, which is in no list', (name, chunk) => {
    expect(getStyleChunk(name)).toBe(chunk);
  });
});

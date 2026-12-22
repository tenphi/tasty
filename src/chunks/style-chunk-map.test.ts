import { predefine } from '../styles/predefined';

import { categorizeStyleKeys } from './definitions';
import { CHUNK_NAMES, STYLE_TO_CHUNK } from './style-chunk-map';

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
        const chunks = new Set(
          names.map((style) => STYLE_TO_CHUNK.get(style) ?? CHUNK_NAMES.MISC),
        );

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
    // Both write `background-image`: a two-color fill layers its overlay under
    // the image, which only works when one handler call sees both.
    const chunks = categorizeStyleKeys({
      fill: '#a #b.10',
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
});

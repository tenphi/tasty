import {
  createRSCCache,
  flushQueue,
  pushRSCCSS,
  queueInlineStyles,
} from './rsc-cache';

describe('pushRSCCSS', () => {
  it('dedupes by key', () => {
    const cache = createRSCCache();

    expect(pushRSCCSS(cache, 'k', '.a { color: red; }')).toBe(true);
    expect(pushRSCCSS(cache, 'k', '.a { color: blue; }')).toBe(false);

    expect(cache.queue).toEqual([{ css: '.a { color: red; }' }]);
  });

  it('replaces a slot-keyed entry in place, keeping its position', () => {
    const cache = createRSCCache();

    pushRSCCSS(cache, 'first', '.first {}');
    pushRSCCSS(cache, 'slot', '.slot { color: red; }', true);
    pushRSCCSS(cache, 'last', '.last {}');

    expect(pushRSCCSS(cache, 'slot', '.slot { color: blue; }', true)).toBe(
      true,
    );

    expect(cache.queue).toEqual([
      { css: '.first {}' },
      { css: '.slot { color: blue; }' },
      { css: '.last {}' },
    ]);
  });

  it('replaces a slot-keyed entry that useStyles() has queued again', () => {
    const cache = createRSCCache();

    pushRSCCSS(cache, 'slot', '.slot { color: red; }', true);
    queueInlineStyles([...flushQueue(cache), { href: 't1', css: '.t1 {}' }], {
      getInlineCache: () => cache,
    });
    pushRSCCSS(cache, 'slot', '.slot { color: blue; }', true);

    expect(cache.queue).toEqual([
      { css: '.slot { color: blue; }' },
      { href: 't1', css: '.t1 {}' },
    ]);
  });

  it('appends a slot-keyed entry after its buffer was flushed', () => {
    const cache = createRSCCache();

    pushRSCCSS(cache, 'slot', '.slot { color: red; }', true);
    expect(flushQueue(cache)).toEqual([{ css: '.slot { color: red; }' }]);

    // The slot is gone with the buffer, so the update appends instead — it
    // still wins by cascade order in the emitted <style> tags.
    pushRSCCSS(cache, 'slot', '.slot { color: blue; }', true);

    expect(cache.queue).toEqual([{ css: '.slot { color: blue; }' }]);
  });
});

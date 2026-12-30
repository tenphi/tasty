import { computeStyles } from '../compute-styles';
import { configure, resetConfig } from '../config';

import {
  flushStyles,
  hasPendingStyleWrites,
  isBatchWindowOpen,
  openBatchWindow,
  closeBatchWindow,
  resetStyleBatch,
} from './batch';
import { StyleInjector } from './injector';
import { PENDING_RULE_INDEX } from './types';
import type { StyleInjectorConfig, StyleRule } from './types';

function rule(selector: string, declarations: string): StyleRule {
  return { selector, declarations } as StyleRule;
}

/** A rule that gets the generated class prepended, like a real component chunk. */
function classRule(declarations: string, selector = ''): StyleRule {
  return { selector, declarations, needsClassName: true } as StyleRule;
}

function makeInjector(
  batchInjection: boolean | 'always' | undefined,
  config?: StyleInjectorConfig,
): StyleInjector {
  return new StyleInjector({
    forceTextInjection: true,
    batchInjection,
    ...config,
  });
}

function cleanDom() {
  document.head.querySelectorAll('[data-tasty]').forEach((el) => el.remove());
  document.body.innerHTML = '';
}

describe('batched injection', () => {
  let injector: StyleInjector;

  beforeEach(() => {
    resetStyleBatch();
    cleanDom();
  });

  afterEach(() => {
    injector?.destroy();
    resetStyleBatch();
    cleanDom();
  });

  // -------------------------------------------------------------------------
  // Gating
  // -------------------------------------------------------------------------

  describe('gating', () => {
    it('writes synchronously when disabled', () => {
      injector = makeInjector(undefined);
      injector.inject([rule('.a.a', 'color: red')]);

      expect(hasPendingStyleWrites()).toBe(false);
      expect(injector.getCSSText()).toContain('color: red');
    });

    it('writes synchronously in window mode with no window open', () => {
      injector = makeInjector(true);
      injector.inject([rule('.a.a', 'color: red')]);

      expect(hasPendingStyleWrites()).toBe(false);
      expect(injector.getCSSText()).toContain('color: red');
    });

    it('defers in window mode while a window is open', () => {
      injector = makeInjector(true);
      openBatchWindow();
      injector.inject([rule('.a.a', 'color: red')]);

      expect(hasPendingStyleWrites()).toBe(true);

      closeBatchWindow();

      expect(hasPendingStyleWrites()).toBe(false);
      expect(injector.getCSSText()).toContain('color: red');
    });

    it('defers unconditionally in always mode', () => {
      injector = makeInjector('always');
      injector.inject([rule('.a.a', 'color: red')]);

      expect(hasPendingStyleWrites()).toBe(true);
    });

    it('flushes on a microtask as a backstop', async () => {
      injector = makeInjector('always');
      injector.inject([rule('.a.a', 'color: red')]);

      expect(hasPendingStyleWrites()).toBe(true);

      await Promise.resolve();

      expect(hasPendingStyleWrites()).toBe(false);
      expect(injector.getCSSText()).toContain('color: red');
    });

    it('resets a window left open by an aborted render', async () => {
      injector = makeInjector(true);
      // A render that queued work and never reached its insertion effect.
      openBatchWindow();
      injector.inject([rule('.a.a', 'color: red')]);

      await Promise.resolve();

      expect(hasPendingStyleWrites()).toBe(false);
      expect(injector.getCSSText()).toContain('color: red');
      // The stale window is gone, so later injections are synchronous again.
      injector.inject([rule('.b.b', 'color: blue')]);
      expect(hasPendingStyleWrites()).toBe(false);
    });

    it('closes the window of an aborted render that wrote nothing', async () => {
      openBatchWindow();
      await Promise.resolve();

      expect(isBatchWindowOpen()).toBe(false);
    });
  });

  // One module-global queue serves every root, so the drain has to keep each
  // root's writes in that root's own sheet and in that root's own order.
  it('keeps per-root order when writes to two roots interleave', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });

    const build = (inj: StyleInjector) => {
      inj.inject([rule('.d1.d1', 'color: d1')], { cacheKey: 'd1' });
      inj.inject([rule('.s1.s1', 'color: s1')], {
        cacheKey: 's1',
        root: shadow,
      });
      inj.inject([rule('.d2.d2', 'color: d2')], { cacheKey: 'd2' });
      inj.inject([rule('.s2.s2', 'color: s2')], {
        cacheKey: 's2',
        root: shadow,
      });
    };

    const sync = makeInjector(undefined);
    build(sync);
    const expectedDoc = sync.getCSSText();
    const expectedShadow = sync.getCSSText({ root: shadow });
    sync.destroy();
    sync.destroy(shadow);

    resetStyleBatch();
    injector = makeInjector('always');
    build(injector);
    flushStyles();

    expect(injector.getCSSText()).toBe(expectedDoc);
    expect(injector.getCSSText({ root: shadow })).toBe(expectedShadow);
    // ...and neither root picked up the other's rules.
    expect(injector.getCSSText()).not.toContain('color: s1');
    expect(injector.getCSSText({ root: shadow })).not.toContain('color: d1');

    injector.destroy(shadow);
    host.remove();
  });

  // -------------------------------------------------------------------------
  // Window lifetime
  // -------------------------------------------------------------------------

  // A window that outlives its commit turns the next provider-less commit into
  // `'always'` mode behind the user's back: writes queued, then flushed by the
  // microtask after layout effects have already measured. Renders and insertion
  // effects do not pair up one-to-one — StrictMode double-invokes render and
  // runs the insertion effect once — so opening has to be idempotent and closing
  // has to close rather than decrement.
  describe('window lifetime', () => {
    it('closes on a single close after repeated opens', () => {
      openBatchWindow();
      openBatchWindow();
      openBatchWindow();
      closeBatchWindow();

      expect(isBatchWindowOpen()).toBe(false);
    });

    it('stops batching once the window has closed', () => {
      injector = makeInjector(true);

      openBatchWindow();
      openBatchWindow();
      closeBatchWindow();

      injector.inject([rule('.after.after', 'color: red')], { cacheKey: 'a' });

      expect(hasPendingStyleWrites()).toBe(false);
      expect(injector.getCSSText()).toContain('color: red');
    });
  });

  // -------------------------------------------------------------------------
  // Class names stay synchronous
  // -------------------------------------------------------------------------

  describe('class name allocation', () => {
    it('returns the same className batched and unbatched', () => {
      const sync = makeInjector(undefined);
      const syncName = sync.inject([rule('', 'color: red')], {
        cacheKey: 'k1',
      }).className;
      sync.destroy();

      injector = makeInjector('always');
      const batchedName = injector.inject([rule('', 'color: red')], {
        cacheKey: 'k1',
      }).className;

      expect(batchedName).toBe(syncName);
      expect(batchedName).not.toBe('');
    });

    it('reuses the pending className for a repeat cacheKey', () => {
      injector = makeInjector('always');
      const first = injector.inject([rule('', 'color: red')], {
        cacheKey: 'k1',
      });
      const second = injector.inject([rule('', 'color: red')], {
        cacheKey: 'k1',
      });

      expect(second.className).toBe(first.className);

      flushStyles();

      // One rule, not two — the second call must not queue the same rules.
      const css = injector.getCSSText();
      expect(css.match(/color: red/g)).toHaveLength(1);
    });

    it('marks a queued className as pending in the registry', () => {
      injector = makeInjector('always');
      const { className } = injector.inject([rule('', 'color: red')], {
        cacheKey: 'k1',
      });
      const registry = injector['sheetManager'].getRegistry(document);

      expect(registry.rules.get(className)!.ruleIndex).toBe(PENDING_RULE_INDEX);

      flushStyles();

      expect(registry.rules.get(className)!.ruleIndex).not.toBe(
        PENDING_RULE_INDEX,
      );
    });
  });

  // -------------------------------------------------------------------------
  // Ordering — the reason everything shares one queue
  // -------------------------------------------------------------------------

  describe('ordering', () => {
    // Global rules and component rules are both style rules that take part in
    // the cascade, so their relative order has to survive batching. Raw CSS
    // lives in its own style element, so its position is decided by element
    // order rather than by the queue and is asserted separately.
    const build = (inj: StyleInjector) => {
      inj.injectGlobal([rule('.g1', 'color: g1')]);
      inj.inject([rule('.c1.c1', 'color: c1')]);
      inj.injectGlobal([rule('.g2', 'color: g2')]);
      inj.inject([rule('.c2.c2', 'color: c2')]);
      inj.injectRawCSS('.raw { color: raw; }');
      inj.inject([rule('.c3.c3', 'color: c3')]);
    };

    const order = (css: string) =>
      ['g1', 'c1', 'g2', 'c2', 'c3']
        .map((token) => [token, css.indexOf(`color: ${token}`)] as const)
        .sort((a, b) => a[1] - b[1])
        .map(([token]) => token);

    it('keeps sheet order identical to unbatched output', () => {
      const sync = makeInjector(undefined);
      build(sync);
      const expected = order(sync.getCSSText());
      const expectedRaw = sync.getRawCSSText();
      sync.destroy();

      injector = makeInjector('always');
      build(injector);
      flushStyles();

      expect(order(injector.getCSSText())).toEqual(expected);
      expect(order(injector.getCSSText())).toEqual([
        'g1',
        'c1',
        'g2',
        'c2',
        'c3',
      ]);
      expect(injector.getRawCSSText()).toBe(expectedRaw);
    });

    // An auto-registered `@property` is queued *by* the write being drained, so
    // appending it would push it behind every rule already in the batch. It has
    // to land where the drain is, which is where the unbatched path puts it.
    const buildWithProperty = (inj: StyleInjector) => {
      inj.inject([classRule('--card-gap: 8px')], { cacheKey: 'p1' });
      inj.inject([classRule('color: tail')], { cacheKey: 'p2' });
    };

    it('keeps a nested @property write in place', () => {
      const sync = makeInjector(undefined);
      buildWithProperty(sync);
      const expected = sync.getCSSText();
      sync.destroy();

      injector = makeInjector('always');
      buildWithProperty(injector);
      flushStyles();

      expect(injector.getCSSText()).toBe(expected);
      expect(
        injector.getCSSText().indexOf('@property --card-gap'),
      ).toBeLessThan(injector.getCSSText().indexOf('color: tail'));
    });

    // Nested or repeated opens — nested providers, StrictMode's double render —
    // must still leave the sheet in unbatched order.
    it('keeps order across repeated opens', () => {
      const sync = makeInjector(undefined);
      buildWithProperty(sync);
      const expected = sync.getCSSText();
      sync.destroy();

      injector = makeInjector(true);
      openBatchWindow();
      openBatchWindow();
      buildWithProperty(injector);
      closeBatchWindow();

      expect(hasPendingStyleWrites()).toBe(false);
      expect(injector.getCSSText()).toBe(expected);
    });
  });

  // -------------------------------------------------------------------------
  // Dispose before flush
  // -------------------------------------------------------------------------

  describe('dispose before flush', () => {
    it.each(['always', false] as const)(
      'leaves a class to a collection (batching: %s)',
      (mode) => {
        injector = makeInjector(mode, { gc: { grace: 0 } });
        const rules = [classRule('color: red')];
        const { className, dispose } = injector.inject(rules);
        // It takes no pin, so nothing says that it needs the class.
        injector.inject(rules, { pin: false });
        dispose();

        expect(injector.getCSSText()).toContain(`.${className}`);
        injector.cleanup();
        expect(injector.getCSSText()).toBe('');
      },
    );

    it('keeps the rule when another owner still holds it', () => {
      injector = makeInjector('always');
      const first = injector.inject([rule('', 'color: red')], {
        cacheKey: 'k1',
      });
      injector.inject([rule('', 'color: red')], { cacheKey: 'k1' });
      first.dispose();
      flushStyles();

      expect(injector.getCSSText()).toContain('color: red');
    });

    it('cancels a queued global rule', () => {
      injector = makeInjector('always');
      const { dispose } = injector.injectGlobal([rule('.g', 'color: gone')]);
      dispose();
      flushStyles();

      expect(injector.getCSSText()).not.toContain('color: gone');
    });

    it('cancels queued raw CSS', () => {
      injector = makeInjector('always');
      const { dispose } = injector.injectRawCSS('.raw { color: gone; }');
      dispose();
      flushStyles();

      expect(injector.getRawCSSText()).not.toContain('color: gone');
    });

    it('cancels queued keyframes without deleting a missing rule', () => {
      injector = makeInjector('always');
      const kf = injector.keyframes({
        from: { opacity: 0 },
        to: { opacity: 1 },
      });
      const name = kf.toString();
      expect(name).not.toBe('');

      expect(() => {
        kf.dispose();
        flushStyles();
      }).not.toThrow();

      expect(injector.getCSSText()).not.toContain(name);
    });
  });

  // -------------------------------------------------------------------------
  // Read APIs flush first
  // -------------------------------------------------------------------------

  describe('reads flush pending writes', () => {
    it('getCSSText', () => {
      injector = makeInjector('always');
      injector.inject([rule('.a.a', 'color: red')]);
      expect(injector.getCSSText()).toContain('color: red');
      expect(hasPendingStyleWrites()).toBe(false);
    });

    it('getCSSTextForClasses', () => {
      injector = makeInjector('always');
      const { className } = injector.inject([classRule('color: red')], {
        cacheKey: 'k1',
      });
      expect(injector.getCSSTextForClasses([className])).toContain(
        'color: red',
      );
    });

    it('gc', () => {
      injector = makeInjector('always');
      injector.inject([rule('.a.a', 'color: red')]);
      injector.gc({ force: true });
      expect(hasPendingStyleWrites()).toBe(false);
    });

    it('isPropertyDefined', () => {
      injector = makeInjector('always');
      injector.property('$batched-prop', {
        syntax: '<length>',
        initialValue: '0px',
      });
      expect(injector.isPropertyDefined('$batched-prop')).toBe(true);
    });

    // The whole read surface, so a new read API that forgets to flush — and
    // would therefore hand back a sheet missing rules that are already queued —
    // shows up here rather than in a consumer.
    const READS: [string, (i: StyleInjector) => unknown][] = [
      ['getCSSText', (i) => i.getCSSText()],
      ['getCSSTextForClasses', (i) => i.getCSSTextForClasses(['t0'])],
      ['getRawCSSText', (i) => i.getRawCSSText()],
      ['isPropertyDefined', (i) => i.isPropertyDefined('$x')],
      ['cleanup', (i) => i.cleanup()],
      ['gc', (i) => i.gc()],
      ['destroy', (i) => i.destroy()],
    ];

    it.each(READS)('%s drains the queue', (_name, read) => {
      injector = makeInjector('always');
      injector.inject([rule('.a.a', 'color: red')], { cacheKey: 'k' });
      expect(hasPendingStyleWrites()).toBe(true);

      read(injector);

      expect(hasPendingStyleWrites()).toBe(false);
    });
  });

  it('writes the rest of the queue when one write fails', () => {
    const error = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const host = frame.contentDocument!.createElement('div');
    frame.contentDocument!.body.append(host);
    const root = host.attachShadow({ mode: 'open' });

    injector = makeInjector('always', { forceTextInjection: false });
    injector.inject([classRule('order: 1')], { root, cacheKey: 'a' });
    injector.injectRawCSS('p { order: 2 }', { root });
    injector.inject([classRule('order: 3')], { cacheKey: 'b' });
    // Its window is gone, and with it the sheets for a shadow root.
    frame.remove();

    expect(injector.getCSSText()).toContain('order: 3');
    expect(hasPendingStyleWrites()).toBe(false);
    expect(error.mock.calls.length + warn.mock.calls.length).toBe(2);

    // The next style is written too.
    injector.inject([classRule('order: 4')], { cacheKey: 'c' });
    expect(injector.getCSSText()).toContain('order: 4');
    error.mockRestore();
    warn.mockRestore();
  });

  it('drops the queue when the config is reset', () => {
    configure({ batchInjection: 'always' });
    computeStyles({ color: 'red' });
    expect(hasPendingStyleWrites()).toBe(true);

    resetConfig();

    expect(hasPendingStyleWrites()).toBe(false);
  });

  // -------------------------------------------------------------------------
  // Produced CSS is byte-identical
  // -------------------------------------------------------------------------

  it('produces the same CSS as the unbatched path', () => {
    const styles: StyleRule[][] = [
      [rule('', 'color: red; padding: 4px')],
      [rule(':hover', 'color: blue')],
      [rule('', 'display: grid; gap: 8px')],
    ];

    const sync = makeInjector(undefined);
    styles.forEach((s, i) => sync.inject(s, { cacheKey: `k${i}` }));
    const expected = sync.getCSSText();
    sync.destroy();

    injector = makeInjector('always');
    styles.forEach((s, i) => injector.inject(s, { cacheKey: `k${i}` }));
    flushStyles();

    expect(injector.getCSSText()).toBe(expected);
  });
});

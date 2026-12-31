import type { MockInstance } from 'vitest';

import { isDevEnv } from './is-dev-env';
import {
  resetStyleWarnings,
  setStyleWarningHandler,
  warnOnceDev,
  warnOnceInDevBuild,
} from './warnings';

/** A page with this value of `localStorage.TASTY_DEBUG`. */
function stubPage(debug: string | null) {
  vi.stubGlobal('window', { localStorage: { getItem: () => debug } });
}

/** A page that may not use storage: reading `localStorage` throws. */
function stubPageWithoutStorage() {
  vi.stubGlobal('window', {
    get localStorage() {
      throw new DOMException('Access is denied', 'SecurityError');
    },
  });
}

let warn: MockInstance<typeof console.warn>;

beforeEach(() => {
  resetStyleWarnings();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  warn.mockRestore();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('isDevEnv', () => {
  it.each([
    ['development', true],
    ['staging', true],
    ['test', false],
    ['production', false],
  ])('with NODE_ENV=%s is %s', (mode, expected) => {
    vi.stubEnv('NODE_ENV', mode);
    expect(isDevEnv()).toBe(expected);

    stubPage(null);
    expect(isDevEnv()).toBe(expected);
  });

  it.each(['true', 'TRUE'])('is on with TASTY_DEBUG=%s', (debug) => {
    vi.stubEnv('NODE_ENV', 'production');
    stubPage(debug);
    expect(isDevEnv()).toBe(true);
  });

  it('follows NODE_ENV where storage is denied', () => {
    stubPageWithoutStorage();
    expect(isDevEnv()).toBe(false);

    vi.stubEnv('NODE_ENV', 'development');
    expect(isDevEnv()).toBe(true);
  });

  it('is off on a page without `process`, unless TASTY_DEBUG is set', () => {
    vi.stubGlobal('process', undefined);
    expect(isDevEnv()).toBe(false);

    stubPage('true');
    expect(isDevEnv()).toBe(true);
  });
});

describe.each([
  ['warnOnceDev', warnOnceDev],
  ['warnOnceInDevBuild', warnOnceInDevBuild],
])('%s', (_name, warnOnce) => {
  it('warns once for each key', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const error = new Error('details');

    warnOnce('a', 'first', [error]);
    warnOnce('a', 'first', [error]);
    warnOnce('b', 'second');

    expect(warn.mock.calls).toEqual([
      ['[Tasty] first', error],
      ['[Tasty] second'],
    ]);
  });

  it.each(['test', 'production'])('is silent with NODE_ENV=%s', (mode) => {
    vi.stubEnv('NODE_ENV', mode);
    warnOnce('a', 'first');
    expect(warn).not.toHaveBeenCalled();

    // A silent call does not use the key up.
    vi.stubEnv('NODE_ENV', 'development');
    warnOnce('a', 'first');
    expect(warn).toHaveBeenCalledOnce();
  });

  it('lets an error of the console through', () => {
    vi.stubEnv('NODE_ENV', 'development');
    warn.mockImplementation(() => {
      throw new Error('No warnings, please');
    });

    expect(() => warnOnce('a', 'first')).toThrow('No warnings, please');
  });

  it('does not need `process`', () => {
    vi.stubGlobal('process', undefined);
    warnOnce('a', 'first');
    expect(warn).not.toHaveBeenCalled();

    stubPage('true');
    warnOnce('a', 'first');
    expect(warn).toHaveBeenCalledOnce();
  });
});

it('shows only the warnings that a production bundle keeps with TASTY_DEBUG', () => {
  vi.stubEnv('NODE_ENV', 'production');
  stubPage('true');

  warnOnceDev('a', 'kept');
  warnOnceInDevBuild('b', 'left out');

  expect(warn.mock.calls).toEqual([['[Tasty] kept']]);
});

it('gives each warning about styles to the handler that is set', () => {
  const handler = vi.fn();
  const restore = setStyleWarningHandler(handler);

  warnOnceInDevBuild('a', 'first', ['details']);
  warnOnceInDevBuild('a', 'first', ['details']);
  restore();
  warnOnceInDevBuild('b', 'second');

  expect(handler.mock.calls).toEqual([
    ['a', 'first', ['details']],
    ['a', 'first', ['details']],
  ]);
});

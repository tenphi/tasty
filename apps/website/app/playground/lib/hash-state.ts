import {
  compressToEncodedURIComponent,
  decompressFromEncodedURIComponent,
} from 'lz-string';
import {
  type PlaygroundExample,
  EXAMPLES,
  DEFAULT_EXAMPLE,
  findExample,
} from './examples';
import { DEFAULT_CONFIG } from './project-files';

export interface PlaygroundState {
  slug: string;
  code: string;
  config: string;
  isModified: boolean;
}

interface CompactPayload {
  e: string;
  c?: string;
  k?: string;
}

const TASTY_3_IMPORT = /(['"])@tenphi\/tasty\1/;
/** `'':` and `_:` as the keys of an object, not the end of `a ? '' : b`. */
const STATE_KEYS =
  /(?<!\?\s*|case\s+|[\w='"\\])(?:''|"")(?=\s*:)|(?<![\w$.'"])(['"]?)_\1(?=\s*:)/g;

/**
 * Links that people shared before Tasty 4 have code for Tasty 3. Its package is
 * not in the sandbox, and its state keys have other names: `''` was the default
 * state, which is `_` now, and `_` was the fallback, which is `__` now.
 */
function upgradeTasty3(source: string): string {
  if (!TASTY_3_IMPORT.test(source)) return source;

  return source
    .replace(new RegExp(TASTY_3_IMPORT, 'g'), '$1@tastyle/react$1')
    .replace(STATE_KEYS, (key) => (key.includes('_') ? '__' : '_'));
}

export function getDefaultState(): PlaygroundState {
  return {
    slug: DEFAULT_EXAMPLE.slug,
    code: DEFAULT_EXAMPLE.code,
    config: DEFAULT_CONFIG,
    isModified: false,
  };
}

export function isStateModified(
  state: { code: string; config: string },
  example: PlaygroundExample,
): boolean {
  return state.code !== example.code || state.config !== DEFAULT_CONFIG;
}

export function encodeHash(state: PlaygroundState): string {
  const example = findExample(state.slug);

  if (!example) return state.slug;

  const modified = isStateModified(state, example);

  if (!modified) return example.slug;

  const payload: CompactPayload = { e: example.slug };

  if (state.code !== example.code) payload.c = state.code;
  if (state.config !== DEFAULT_CONFIG) payload.k = state.config;

  return compressToEncodedURIComponent(JSON.stringify(payload));
}

export function decodeHash(hash: string): PlaygroundState {
  const raw = hash.replace(/^#/, '');

  if (!raw) return getDefaultState();

  const matchedExample = findExample(raw);

  if (matchedExample) {
    return {
      slug: matchedExample.slug,
      code: matchedExample.code,
      config: DEFAULT_CONFIG,
      isModified: false,
    };
  }

  try {
    const json = decompressFromEncodedURIComponent(raw);

    if (!json) return getDefaultState();

    const payload: CompactPayload = JSON.parse(json);
    const baseExample = findExample(payload.e) ?? DEFAULT_EXAMPLE;

    const state: PlaygroundState = {
      slug: baseExample.slug,
      code: upgradeTasty3(payload.c ?? baseExample.code),
      config: upgradeTasty3(payload.k ?? DEFAULT_CONFIG),
      isModified: false,
    };

    state.isModified = isStateModified(state, baseExample);

    return state;
  } catch {
    return getDefaultState();
  }
}

let hashUpdateTimer: ReturnType<typeof setTimeout> | undefined;

export function updateHashDebounced(state: PlaygroundState, delay = 500) {
  clearTimeout(hashUpdateTimer);
  hashUpdateTimer = setTimeout(() => {
    const hash = encodeHash(state);
    const url = new URL(window.location.href);

    url.hash = hash;
    window.history.replaceState(null, '', url.toString());
  }, delay);
}

export { EXAMPLES, DEFAULT_EXAMPLE, findExample };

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

const TASTY_3_IMPORT = /['"]@tenphi\/tasty['"/]/;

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
      code: payload.c ?? baseExample.code,
      config: payload.k ?? DEFAULT_CONFIG,
      isModified: false,
    };

    state.isModified = isStateModified(state, baseExample);

    return state;
  } catch {
    return getDefaultState();
  }
}

/**
 * Links that people shared before Tasty 4 have code for Tasty 3, whose package is
 * not in the sandbox. This puts the code for Tasty 4 into the address.
 */
export async function upgradeHash(): Promise<void> {
  const state = decodeHash(window.location.hash);
  const files = (['code', 'config'] as const).filter((file) =>
    TASTY_3_IMPORT.test(state[file]),
  );

  if (files.length === 0) return;

  const { migrateTasty3 } = await import('./migrate-tasty-3.mjs');
  const sources = migrateTasty3(files.map((file) => state[file]));

  files.forEach((file, i) => {
    state[file] = sources[i];
  });
  replaceHash(encodeHash(state));
}

function replaceHash(hash: string) {
  const url = new URL(window.location.href);

  url.hash = hash;
  window.history.replaceState(null, '', url.toString());
}

let hashUpdateTimer: ReturnType<typeof setTimeout> | undefined;

export function updateHashDebounced(state: PlaygroundState, delay = 500) {
  clearTimeout(hashUpdateTimer);
  hashUpdateTimer = setTimeout(() => replaceHash(encodeHash(state)), delay);
}

export { EXAMPLES, DEFAULT_EXAMPLE, findExample };

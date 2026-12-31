/**
 * Keyframes Utilities
 *
 * Optimized utilities for extracting and processing keyframes in styles.
 * Designed for zero overhead when no keyframes are used.
 */

import { getFunctionsKey } from '../functions';
import type { KeyframesSteps } from '../injector/types';
import type { StyleResult } from '../pipeline';
import { isAnimationKeyword, scanAnimationNames } from '../styles/animation';
import type { Styles } from '../styles/types';
import { hashString } from '../utils/hash';
import { parseStyle } from '../utils/styles';

// ============================================================================
// Constants
// ============================================================================

const KEYFRAMES_KEY = '@keyframes';

// ============================================================================
// Extraction Functions
// ============================================================================

/**
 * Extract local @keyframes from styles object.
 * Returns null if no local keyframes (fast path).
 */
export function extractLocalKeyframes(
  styles: Styles,
): Record<string, KeyframesSteps> | null {
  const keyframes = styles[KEYFRAMES_KEY];
  if (!keyframes || typeof keyframes !== 'object') {
    return null;
  }
  return keyframes as Record<string, KeyframesSteps>;
}

/**
 * Merge local and global keyframes.
 * Local keyframes take priority over global.
 * Returns null if no keyframes exist (fast path).
 */
export function mergeKeyframes(
  local: Record<string, KeyframesSteps> | null,
  global: Record<string, KeyframesSteps> | null,
): Record<string, KeyframesSteps> | null {
  if (!local && !global) return null;
  if (!local) return global;
  if (!global) return local;
  // Local overrides global
  return { ...global, ...local };
}

// ============================================================================
// Animation Name Extraction
// ============================================================================

/**
 * Extract animation names from the value of `animation` or `animation-name`
 * (handles mappings and arrays).
 *
 * Example: "fadeIn 300ms, slideIn 500ms ease-out" → ["fadeIn", "slideIn"]
 */
function extractAnimationNamesFromStyleValue(
  property: string,
  value: unknown,
  names: Set<string>,
): void {
  if (typeof value === 'string') {
    // A `$name` can be a replace token.
    const css = value.includes('$') ? parseStyle(value).output : value;
    for (const name of scanAnimationNames(property, css)) names.add(name);
  } else if (Array.isArray(value)) {
    // Responsive array
    for (const v of value) {
      extractAnimationNamesFromStyleValue(property, v, names);
    }
  } else if (value && typeof value === 'object') {
    // State mapping
    for (const v of Object.values(value)) {
      extractAnimationNamesFromStyleValue(property, v, names);
    }
  }
}

function collectAnimationNamesFromStyles(
  styles: Styles,
  names: Set<string>,
): void {
  if ('animation' in styles) {
    extractAnimationNamesFromStyleValue('animation', styles.animation, names);
  }

  if ('animationName' in styles) {
    extractAnimationNamesFromStyleValue(
      'animation-name',
      styles.animationName,
      names,
    );
  }

  for (const [key, value] of Object.entries(styles)) {
    if (key === '$' || key === KEYFRAMES_KEY) continue;

    if (
      (key.startsWith('&') || key.startsWith('.') || /^[A-Z]/.test(key)) &&
      value &&
      typeof value === 'object'
    ) {
      collectAnimationNamesFromStyles(value as Styles, names);
    }
  }
}

/**
 * Extract all animation names referenced in styles.
 * Scans 'animation' and 'animationName' properties including in state mappings.
 * Returns empty set if no animation properties found (fast path).
 */
export function extractAnimationNamesFromStyles(styles: Styles): Set<string> {
  const names = new Set<string>();
  collectAnimationNamesFromStyles(styles, names);
  return names;
}

/**
 * The name a local `@keyframes` block is emitted under.
 *
 * Content-addressed, and a pure function of what was authored: the same steps
 * always produce the same name, and different steps under the same authored
 * name cannot collide. That is what lets the server and the client agree —
 * a name handed out by whichever injector happened to see the definition first
 * depends on run order, so the two would disagree on both the animation name
 * and the class that references it.
 */
function resolveKeyframesName(
  authored: string,
  steps: KeyframesSteps,
  styles: Styles,
): string {
  const content = JSON.stringify(steps) + getFunctionsKey(styles);
  return `${authored}-${hashString(content)}`;
}

/**
 * The emitted name for each `@keyframes` that `styles` animate, by authored
 * name. Pure — the server, the RSC pass and the client all reach the same
 * answer.
 */
export function resolveKeyframesNames(
  used: Record<string, KeyframesSteps>,
  styles: Styles,
): Map<string, string> {
  const names = new Map<string, string>();

  for (const [authored, steps] of Object.entries(used)) {
    names.set(authored, resolveKeyframesName(authored, steps, styles));
  }

  return names;
}

/** Replace local animation names and collect the definitions each rule uses. */
export function replaceAnimationNames(
  declarations: string,
  nameMap: Map<string, string>,
  usedNames: Set<string>,
): string {
  // Fast path: no animation properties
  if (nameMap.size === 0 || !declarations.includes('animation'))
    return declarations;

  const parts = declarations.split(';');

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) continue;

    const prop = part.slice(0, colonIdx).trim().toLowerCase();

    if (prop === 'animation' || prop === 'animation-name') {
      let value = part.slice(colonIdx + 1);

      const hasName = (name: string) =>
        findWord(value, name) !== -1 && !isAnimationKeyword(prop, name);

      // Before the first replacement, which can bring in another name.
      for (const original of nameMap.keys()) {
        if (hasName(original)) usedNames.add(original);
      }

      for (const [original, injected] of nameMap) {
        if (hasName(original)) value = replaceWord(value, original, injected);
      }

      parts[i] = part.slice(0, colonIdx + 1) + value;
    }
  }

  return parts.join(';');
}

/**
 * Point a chunk's rules at the resolved keyframe names, and fold those names
 * into its cache key.
 *
 * Both halves matter, and both have to happen before the rules are written
 * anywhere: the declarations have to name the animation that will exist, and
 * the key has to distinguish two components that authored the same shorthand
 * over different definitions. Shared by the client, the server and the compiler
 * so they cannot disagree about either.
 */
export function applyKeyframeNames(
  ruleset: StyleResult[],
  keyframeNames: Map<string, string> | null | undefined,
  baseKey = '',
): { animations: string[]; rules: StyleResult[]; cacheKey: string } {
  if (!keyframeNames || keyframeNames.size === 0) {
    return { animations: [], rules: ruleset, cacheKey: baseKey };
  }

  const usedNames = new Set<string>();
  const rules = ruleset.map((rule) => ({
    ...rule,
    declarations: replaceAnimationNames(
      rule.declarations,
      keyframeNames,
      usedNames,
    ),
  }));

  // Keep definition order for ownership bookkeeping. The cache fragment below
  // is sorted independently so class names stay order-insensitive.
  const animations = [...keyframeNames.keys()].filter((authored) =>
    usedNames.has(authored),
  );
  const names = animations
    .map((authored) => `${authored}=${keyframeNames.get(authored)}`)
    .sort();

  return {
    animations,
    rules,
    cacheKey: names.length ? `${baseKey}\u0000kf:${names.join(',')}` : baseKey,
  };
}

/**
 * Replace a word in a string (word boundary aware, no regex).
 */
function replaceWord(str: string, word: string, replacement: string): string {
  let result = str;
  let idx = 0;

  while ((idx = findWord(result, word, idx)) !== -1) {
    result =
      result.slice(0, idx) + replacement + result.slice(idx + word.length);
    idx += replacement.length;
  }

  return result;
}

function findWord(str: string, word: string, from = 0): number {
  let idx = from;

  while ((idx = str.indexOf(word, idx)) !== -1) {
    const before = idx === 0 ? ' ' : str[idx - 1];
    const end = idx + word.length;
    const after = end === str.length ? ' ' : str[end];

    if (!/[\w-]/.test(before + after)) {
      return idx;
    }
    idx = end;
  }

  return -1;
}

// ============================================================================
// Used Keyframes
// ============================================================================

/**
 * The keyframes that the styles animate, by their authored names. The ones that
 * the styles define win over the global ones. Without any, nothing is scanned.
 */
export function getUsedKeyframes(
  styles: Styles,
  globalKeyframes: Record<string, KeyframesSteps> | null = null,
): Record<string, KeyframesSteps> | null {
  const local = extractLocalKeyframes(styles);
  if (!local && !globalKeyframes) return null;

  const usedNames = extractAnimationNamesFromStyles(styles);
  if (usedNames.size === 0) return null;

  const keyframes = mergeKeyframes(local, globalKeyframes)!;
  const used: Record<string, KeyframesSteps> = {};
  let hasAny = false;

  for (const name of usedNames) {
    if (keyframes[name]) {
      used[name] = keyframes[name];
      hasAny = true;
    }
  }

  return hasAny ? used : null;
}

// ============================================================================
// Selector Mode
// ============================================================================

/**
 * Selector-mode rules, and the keyframes that they animate, under the names
 * that the rules now reference.
 */
export interface SelectorKeyframes {
  rules: StyleResult[];
  keyframes: Map<string, KeyframesSteps>;
}

/**
 * Point selector-mode rules (global styles, `useGlobalStyles`) at the
 * keyframes they animate, as the class path does: local `@keyframes` and the
 * given global ones are emitted under resolved names, and the `animation`
 * declarations are rewritten to match.
 *
 * Only keyframes the rendered rules actually reference are returned.
 */
export function resolveSelectorKeyframes(
  styles: Styles,
  rules: StyleResult[],
  globalKeyframes: Record<string, KeyframesSteps> | null,
): SelectorKeyframes {
  const used = getUsedKeyframes(styles, globalKeyframes) ?? {};
  const names = resolveKeyframesNames(used, styles);
  const { animations, rules: renamed } = applyKeyframeNames(rules, names);

  return {
    rules: renamed,
    keyframes: new Map(
      animations.map((authored) => [names.get(authored)!, used[authored]]),
    ),
  };
}

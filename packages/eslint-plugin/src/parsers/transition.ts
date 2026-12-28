import { KNOWN_CSS_PROPERTIES, SEMANTIC_TRANSITIONS } from '../constants.js';
import { transitionWordKind } from '../tasty-source.js';
import { scanTokens, type ScannedToken } from './utils.js';

export interface TransitionEntry {
  words: ScannedToken[];
  name?: ScannedToken;
  duration?: ScannedToken;
  /** Whether a time follows the duration. It is the delay. */
  hasDelay: boolean;
}

/**
 * Splits a `transition` value into its entries, and finds the parts of each as
 * Tasty does: by what a word is, not by its place.
 */
export function readTransition(value: string): TransitionEntry[] {
  const entries: ScannedToken[][] = [[]];
  for (const token of scanTokens(value)) {
    if (token.value) entries.at(-1)!.push(token);
    if (token.isComma) entries.push([]);
  }

  return entries
    .filter((words) => words.length > 0)
    .map((words) => {
      const isKind = (word: ScannedToken, ...kinds: string[]) =>
        kinds.includes(
          // Tasty gets a `$token` as `var()`, and `$$name` as a name.
          /^\$[^$]/.test(word.value)
            ? 'function'
            : transitionWordKind(word.value.toLowerCase()),
        );
      const times = words.filter((word) => isKind(word, 'time', 'function'));
      return {
        words,
        name: words.find((word) => isKind(word, 'name')),
        duration: times[0],
        hasDelay: times.length > 1,
      };
    });
}

/**
 * Styles of Tasty that are no property of CSS and have no transition: the name
 * goes to CSS as it is, and animates nothing.
 */
const NON_TRANSITION_STYLE_NAMES = new Set(['flow']);

/**
 * Whether a transition can have this name: one of Tasty's, or a property, as a
 * style key or as CSS writes it. All work in any case.
 */
export function isTransitionName(name: string): boolean {
  const lower = name.toLowerCase();
  const camelCase = lower.replace(/-([a-z])/g, (_, char: string) =>
    char.toUpperCase(),
  );
  return (
    !NON_TRANSITION_STYLE_NAMES.has(lower) &&
    (SEMANTIC_TRANSITIONS.has(lower) ||
      KNOWN_CSS_PROPERTIES.has(name) ||
      KNOWN_CSS_PROPERTIES.has(camelCase) ||
      lower === 'all' ||
      lower === 'none')
  );
}

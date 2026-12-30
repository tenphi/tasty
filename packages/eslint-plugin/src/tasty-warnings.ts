/**
 * What Tasty says about a style, read by running its own code. Lint reports
 * these texts as they are, so the editor and the console say the same.
 */

import {
  BOX_CORNERS,
  BOX_SIDES,
  DIRECTIONAL_STYLES,
  LOGICAL_EDGES,
} from './constants.js';
import { isBuiltInFunction, isListed } from './parsers/value-parser.js';
import {
  clearParseCache,
  dropEmptyValue,
  extractPredefinedStateRefs,
  getGlobalParser,
  getNestedSelectors,
  getStyleHandlers,
  isAliasName,
  isLostInherit,
  parseStateKey,
  readStateMap,
  setStyleWarningHandler,
  setWarningHandler,
  warnAtKey,
  warnSelectorKey,
} from './tasty-source.js';
import type { ResolvedConfig } from './types.js';

/** The rules that report what Tasty says about a value. */
export type ValueRule =
  | 'prefer-fill-mix'
  | 'valid-color-token'
  | 'valid-directional-modifier'
  | 'valid-preset'
  | 'valid-radius-shape'
  | 'valid-transition'
  | 'valid-value';

interface ValueWarning {
  rule: ValueRule;
  message: string;
  /** Whether it is about the parts of the value, not about one of them. */
  isAboutParts: boolean;
}

/** The warnings that Tasty gives while `read` runs, the first for each key. */
function collectWarnings(read: () => void): Map<string, string> {
  const warnings = new Map<string, string>();
  const restoreStyles = setStyleWarningHandler((key, message, details = []) => {
    if (!warnings.has(key)) warnings.set(key, [message, ...details].join(' '));
  });
  const restoreSelectors = setWarningHandler(({ message }) => {
    warnings.set(message, message);
  });
  try {
    read();
  } finally {
    restoreStyles();
    restoreSelectors();
  }
  return warnings;
}

function collectTexts(read: () => void): string[] {
  return [...collectWarnings(read).values()];
}

/** Tasty reads most texts once, and warns only then. So the answers are kept. */
function memoize<T>(read: (key: string) => T): (key: string) => T {
  const answers = new Map<string, T>();
  return (key) => {
    let answer = answers.get(key);
    if (answer === undefined) answers.set(key, (answer = read(key)));
    return answer;
  };
}

const RE_SIDE = new RegExp(
  `(?:^|[\\s,])(?:${[...BOX_CORNERS, ...BOX_SIDES, ...LOGICAL_EDGES, 'dock'].join('|')})(?![\\w-])`,
);

/** Which rule reports a warning, so that no two of them do. */
function ruleFor(
  style: string,
  value: string | number,
  key: string,
  message: string,
): ValueRule {
  // The other rules read only text.
  if (typeof value === 'number') return 'valid-value';
  if (key.startsWith('colors:'))
    return message.endsWith('`image` style.')
      ? 'valid-value'
      : 'prefer-fill-mix';
  // One color token. A color made of more is a matter of the value.
  if (/^dropped-color:#[^#+/]*$/.test(key)) return 'valid-color-token';
  if (!key.startsWith('value:')) return 'valid-value';

  if (style === 'preset') return 'valid-preset';
  if (style === 'transition') return 'valid-transition';
  if (style === 'radius' && /^\s*[a-z]+\s*$/i.test(value))
    return 'valid-radius-shape';
  if (DIRECTIONAL_STYLES.has(style) && RE_SIDE.test(value))
    return 'valid-directional-modifier';
  return 'valid-value';
}

function runHandlers(style: string, value: string | number): unknown[] {
  const styles = { [style]: dropEmptyValue(style, value) };
  return getStyleHandlers(style).map((handler) => handler(styles));
}

/**
 * Whether a fix can write a new value in place of the old one: the CSS is the
 * same, with no new warning, or Tasty can't read the old value.
 */
export function canReplace(style: string, old: string, value: string): boolean {
  const [before, after] = [old, value].map((text) => {
    let css = '';
    const { size } = collectWarnings(() => {
      getGlobalParser().clearCache();
      css = JSON.stringify(runHandlers(style, text));
    });
    // `currentColor` is `currentcolor`, and a space can follow a comma.
    return { css: css.toLowerCase().replace(/\s/g, ''), warnings: size };
  });
  return (
    after.warnings < before.warnings ||
    (after.warnings === before.warnings && after.css === before.css)
  );
}

const readValue = memoize((text): ValueWarning[] => {
  const [style, value] = JSON.parse(text) as [string, string | number];

  const warnings = collectWarnings(() => {
    // The parser is one for all styles, and warns about a text once.
    getGlobalParser().clearCache();
    runHandlers(style, value);
  });
  return [...warnings].map(([key, message]) => ({
    rule: ruleFor(style, value, key, message),
    message,
    isAboutParts: key.startsWith('value:'),
  }));
});

/** Whether a value calls a function of the project, one of `configure()`. */
function callsOwnFunction(
  value: string,
  functions: ResolvedConfig['functions'],
): boolean {
  return [...value.toLowerCase().matchAll(/(?<![\w$-])([a-z][\w-]*)\(/g)].some(
    ([, name]) =>
      functions ? isListed(name, functions) : !isBuiltInFunction(name),
  );
}

/**
 * What Tasty says about the value of a style, and the rule that reports it.
 * What a function of the config gives is unknown, so the parts of a value with
 * one can't be checked.
 */
export function valueWarnings(
  style: string,
  value: string | number,
  { functions, styles }: Pick<ResolvedConfig, 'functions' | 'styles'>,
): ValueWarning[] {
  // The project gave this style another handler.
  if (styles.includes(style)) return [];
  // `no-important` reports it, and the rest is checked once it is gone.
  if (/!important/i.test(String(value))) return [];

  const warnings = readValue(JSON.stringify([style, value]));
  return warnings.length > 0 && callsOwnFunction(String(value), functions)
    ? warnings.filter(({ isAboutParts }) => !isAboutParts)
    : warnings;
}

/** The part of `valueWarnings()` that one rule reports. */
export function valueWarningsFor(
  rule: ValueRule,
  style: string,
  value: string,
  config: ResolvedConfig,
): string[] {
  return valueWarnings(style, value, config)
    .filter((warning) => warning.rule === rule)
    .map(({ message }) => message);
}

/** Takes each alias in the texts for one that is defined, as a modifier. */
function definedAliases(...texts: string[]): Record<string, string> {
  return Object.fromEntries(
    texts.flatMap(extractPredefinedStateRefs).map((alias) => [alias, 'alias']),
  );
}

function readStateKey(key: string, aliases: Record<string, string>): string[] {
  return collectTexts(() => {
    clearParseCache();
    parseStateKey(key, {
      context: { localPredefinedStates: aliases, globalPredefinedStates: {} },
    });
  });
}

/** What Tasty says about a state key, if each alias in it is defined. */
export const stateKeyWarnings = memoize((key) =>
  readStateKey(key, definedAliases(key)),
);

/** Whether a state names an alias, itself or through the aliases in it. */
function namesAlias(
  state: string,
  alias: string,
  definitions: Record<string, string>,
  seen = new Set<string>(),
): boolean {
  return extractPredefinedStateRefs(state).some((name) => {
    if (name === alias) return true;
    if (seen.has(name)) return false;
    seen.add(name);
    return namesAlias(definitions[name] ?? '', alias, definitions, seen);
  });
}

/**
 * What Tasty says about a key with an alias that stands for `definition`. The
 * other `definitions` matter only if they lead back to it: what is wrong with
 * one of them is reported there.
 */
export function stateDefinitionWarnings(
  alias: string,
  definition: string,
  definitions: Record<string, string>,
): string[] {
  return readStateKey(alias, {
    ...definedAliases(definition),
    ...(namesAlias(definition, alias, definitions) && definitions),
    [alias]: definition,
  });
}

/** What Tasty says about a state key with an alias that is not defined. */
export function unknownAliasWarnings(key: string, alias: string): string[] {
  const { [alias]: _unknown, ...aliases } = definedAliases(key);
  return readStateKey(key, aliases);
}

/** What Tasty says about the name of a state alias. */
export function aliasNameWarnings(name: string): string[] {
  return collectTexts(() => isAliasName(name));
}

/** What Tasty says about a state with another state map as its value. */
export function nestedMapWarnings(
  style: string,
  state: string,
  nestedStates: string[],
): string[] {
  const nested = Object.fromEntries(nestedStates.map((name) => [name, true]));
  const warnings = collectWarnings(() =>
    readStateMap({ [state]: nested }, style),
  );
  // It can warn about the key too, which `valid-state-key` reports.
  return [...warnings].flatMap(([key, message]) =>
    key.startsWith('nested-state-map:') ? [message] : [],
  );
}

/** What Tasty says about an `'@inherit'` that has nothing to take. */
export function lostInheritWarnings(
  value: string,
  style: string,
  state?: string,
): string[] {
  return collectTexts(() => isLostInherit(value, style, state));
}

/** What Tasty says about a style key that is a selector or a state. */
export function styleKeyWarnings(
  key: string,
  isInSubElement: boolean,
): string[] {
  return collectTexts(() => {
    if (key[0] === '@') warnAtKey(key, {});
    else warnSelectorKey(key, isInSubElement);
  });
}

/** What Tasty says about the `$` of a sub-element. */
export function affixWarnings(name: string, affix: string): string[] {
  return collectTexts(() => getNestedSelectors(name, { $: affix }, false));
}

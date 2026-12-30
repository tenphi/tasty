/**
 * A read-only snapshot of the resolved configuration: what `configure()` and
 * its plugins defined, merged the way the engine uses it. Tools read it to
 * answer "what does this project define?" without reaching into module state
 * or `globalThis` keys.
 */

import { getGlobalRecipes, getNamePrefix } from './config';
import {
  getEffectiveProperties,
  getGlobalConfigTokens,
  getGlobalCounterStyles,
  getGlobalFontFaces,
  getGlobalFunctions,
  getGlobalKeyframes,
  getGlobalStyles,
} from './config-resources';
import type {
  CounterStyleDescriptors,
  FontFaceInput,
  FunctionDefinition,
  KeyframesSteps,
  PropertyDefinition,
} from './injector/types';
import type { UnitHandler } from './parser/types';
import { getGlobalPredefinedStates } from './states';
import { getBaseStyleProps } from './styles/base-props';
import type { ConfigTokens, RecipeStyles, Styles } from './styles/types';
import {
  CUSTOM_UNITS,
  getGlobalParseFunctions,
  getGlobalParser,
  getGlobalPredefinedTokens,
} from './utils/styles';

export interface TastyConfigInspection {
  /**
   * Design tokens: `#name` colors and `$name` values, each a value or a state
   * map such as `{ _: '#purple', '@dark': '#violet' }`. Includes the tokens
   * that `presets` generate (`$h1-font-size`, …).
   */
  tokens: ConfigTokens;
  /**
   * Typography preset names: every name with a `$<name>-font-size` token,
   * which is what the `preset` style reads.
   */
  presets: string[];
  /** Parse-time replace tokens, the built-in `#clear` included. */
  replaceTokens: Record<string, string>;
  /** Recipes, by name. */
  recipes: Record<string, RecipeStyles>;
  /** State aliases, such as `'@mobile': '@media(w < 768px)'`. */
  states: Record<string, string>;
  /** Every unit, the built-in ones included: a CSS value or a handler. */
  units: Record<string, string | UnitHandler>;
  /** Units that are not built in. */
  customUnits: string[];
  /**
   * Parse functions, called as `name(…)` in style values. With the polyfill, also
   * the `--name` of each CSS function.
   */
  functions: string[];
  /** CSS `@function` definitions, by name (`$$name` in `configure()`). */
  cssFunctions: Record<string, FunctionDefinition>;
  keyframes: Record<string, KeyframesSteps>;
  /**
   * Registered `@property` definitions, the built-in ones (`#white`, `$gap`,
   * …) included. A `#name` or `$name` here has a value even with no token.
   */
  properties: Record<string, PropertyDefinition>;
  fontFaces: Record<string, FontFaceInput>;
  counterStyles: Record<string, CounterStyleDescriptors>;
  /** Global styles, by selector. */
  globalStyles: Record<string, Styles>;
  /** Style names promoted to props on every component. */
  baseStyleProps: string[];
  /** The prefix of generated class, keyframe and counter-style names. */
  namePrefix: string;
}

const PRESET_TOKEN = /^\$(.+)-font-size$/;

/** A deep copy of plain objects and arrays; functions and the rest are kept. */
function copy<T>(value: T): T {
  if (Array.isArray(value)) return value.map(copy) as T;
  if (value !== null && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, copy(item)]),
      ) as T;
    }
  }
  return value;
}

/**
 * Read the resolved configuration. It never configures, renders or locks
 * anything, so it is safe to call before, between and after `configure()`
 * calls. The records are copies: changing them changes nothing in Tasty.
 *
 * @example
 * ```ts
 * import { configure, inspectConfig } from '@tastyle/react';
 *
 * configure({ tokens: { '#primary': '#7a4cff' } });
 * inspectConfig().tokens['#primary']; // '#7a4cff'
 * ```
 */
export function inspectConfig(): TastyConfigInspection {
  const tokens = copy(getGlobalConfigTokens() ?? {});
  const units = { ...(getGlobalParser().getUnits() ?? CUSTOM_UNITS) };

  return {
    tokens,
    presets: Object.keys(tokens).flatMap((name) => {
      const match = PRESET_TOKEN.exec(name);
      return match ? [match[1]] : [];
    }),
    replaceTokens: { ...getGlobalPredefinedTokens() },
    recipes: copy(getGlobalRecipes() ?? {}),
    states: { ...getGlobalPredefinedStates() },
    units,
    customUnits: Object.keys(units).filter(
      (name) => !Object.hasOwn(CUSTOM_UNITS, name),
    ),
    functions: Object.keys(getGlobalParseFunctions()),
    cssFunctions: copy(getGlobalFunctions() ?? {}),
    keyframes: copy(getGlobalKeyframes() ?? {}),
    properties: copy(getEffectiveProperties()),
    fontFaces: copy(getGlobalFontFaces() ?? {}),
    counterStyles: copy(getGlobalCounterStyles() ?? {}),
    globalStyles: copy(getGlobalStyles() ?? {}),
    baseStyleProps: [...getBaseStyleProps()],
    namePrefix: getNamePrefix(),
  };
}

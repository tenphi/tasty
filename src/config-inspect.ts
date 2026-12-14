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
   * map such as `{ '': '#purple', '@dark': '#violet' }`. Includes the tokens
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
  /** Parse functions, called as `name(…)` in style values. */
  functions: string[];
  /** CSS `@function` definitions, by name (`$$name` in `configure()`). */
  cssFunctions: string[];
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

const BUILT_IN_UNITS = new Set(Object.keys(CUSTOM_UNITS));
const PRESET_TOKEN = /^\$(.+)-font-size$/;

/**
 * Read the resolved configuration. It never configures, renders or locks
 * anything, so it is safe to call before, between and after `configure()`
 * calls. The records are copies: changing them changes nothing in Tasty.
 *
 * @example
 * ```ts
 * import { configure, inspectConfig } from '@tenphi/tasty/core';
 *
 * configure({ tokens: { '#primary': '#7a4cff' } });
 * inspectConfig().tokens['#primary']; // '#7a4cff'
 * ```
 */
export function inspectConfig(): TastyConfigInspection {
  const tokens = { ...(getGlobalConfigTokens() ?? {}) };
  const units = { ...(getGlobalParser().getUnits() ?? CUSTOM_UNITS) };

  return {
    tokens,
    presets: Object.keys(tokens).flatMap((name) => {
      const match = PRESET_TOKEN.exec(name);
      return match ? [match[1]] : [];
    }),
    replaceTokens: { ...getGlobalPredefinedTokens() },
    recipes: { ...(getGlobalRecipes() ?? {}) },
    states: { ...getGlobalPredefinedStates() },
    units,
    customUnits: Object.keys(units).filter((name) => !BUILT_IN_UNITS.has(name)),
    functions: Object.keys(getGlobalParseFunctions()),
    cssFunctions: Object.keys(getGlobalFunctions() ?? {}),
    keyframes: { ...(getGlobalKeyframes() ?? {}) },
    properties: { ...getEffectiveProperties() },
    fontFaces: { ...(getGlobalFontFaces() ?? {}) },
    counterStyles: { ...(getGlobalCounterStyles() ?? {}) },
    globalStyles: { ...(getGlobalStyles() ?? {}) },
    baseStyleProps: [...getBaseStyleProps()],
    namePrefix: getNamePrefix(),
  };
}

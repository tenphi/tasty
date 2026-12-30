/**
 * DOM-free storage for configured CSS resources shared by the browser runtime
 * and server collectors.
 *
 * Astro can evaluate middleware and application code in separate module
 * graphs, so resources used by SSR are mirrored on globalThis. Keeping this
 * state outside config.ts lets server-only entrypoints read it without loading
 * StyleInjector and the rest of the browser runtime.
 */

import type {
  CounterStyleDescriptors,
  FontFaceInput,
  FunctionDefinition,
  KeyframesSteps,
  PropertyDefinition,
} from './injector/types';
import type { EffectiveDefinition } from './properties';
import { getEffectiveDefinition, indexPropertiesByName } from './properties';
import { DEFAULT_PROPERTIES } from './properties/defaults';
import { inferPropertyTypes } from './properties/infer-types';
import type { InferenceRule, PropertyGraph } from './properties/infer-types';
import type { StyleConfiguration } from './ssr/configured-styles';
import {
  formatPropertyDeclarations,
  hasPropertyType,
} from './ssr/format-property';
import type { ConfigTokens, Styles } from './styles/types';
import { checkInDevBuild, warnNameConflict } from './utils/warnings';

interface RuntimeConfigState {
  autoPropertyTypes?: boolean;
  namePrefix?: string;
  nonce?: string;
}

let runtimeConfig: RuntimeConfigState | null = null;
let globalFontFace: Record<string, FontFaceInput> | null = null;
let globalCounterStyle: Record<string, CounterStyleDescriptors> | null = null;
let globalFunction: Record<string, FunctionDefinition> | null = null;
let globalProperties: Record<string, PropertyDefinition> | null = null;
let globalConfigTokens: ConfigTokens | null = null;
let globalStyles: Record<string, Styles> | null = null;
let globalKeyframes: Record<string, KeyframesSteps> | null = null;

const GTKEY_TOKENS = '__tastyle_cfg_tokens__';
const GTKEY_FONT_FACE = '__tastyle_cfg_font_face__';
const GTKEY_COUNTER_STYLE = '__tastyle_cfg_counter_style__';
const GTKEY_FUNCTION = '__tastyle_cfg_function__';
const GTKEY_PROPERTIES = '__tastyle_cfg_properties__';
const GTKEY_GLOBAL_STYLES = '__tastyle_cfg_global_styles__';
const GTKEY_KEYFRAMES = '__tastyle_cfg_keyframes__';
const GTKEY_RUNTIME = '__tastyle_cfg_runtime__';

function setOnGlobalThis(key: string, value: unknown): void {
  (globalThis as Record<string, unknown>)[key] = value;
}

function getFromGlobalThis<T>(key: string): T | undefined {
  return (globalThis as Record<string, unknown>)[key] as T | undefined;
}

export function getRuntimeConfigState(): RuntimeConfigState | null {
  return runtimeConfig;
}

export function setRuntimeConfigState(config: RuntimeConfigState): void {
  runtimeConfig = config;
  setOnGlobalThis(GTKEY_RUNTIME, {
    // The defaults of another module graph don't replace the setting.
    autoPropertyTypes:
      config.autoPropertyTypes ?? getSharedConfig()?.autoPropertyTypes,
  });
}

/** What all module graphs know. It is another object after `configure()`. */
export function getSharedConfig(): RuntimeConfigState | undefined {
  return getFromGlobalThis(GTKEY_RUNTIME);
}

/** Whether a value can give a property its type: `autoPropertyTypes`. */
export function hasAutoPropertyTypes(): boolean {
  return getSharedConfig()?.autoPropertyTypes !== false;
}

export function getEffectiveProperties(): Record<string, PropertyDefinition> {
  const properties =
    globalProperties ??
    getFromGlobalThis<Record<string, PropertyDefinition>>(GTKEY_PROPERTIES);
  return properties
    ? { ...DEFAULT_PROPERTIES, ...properties }
    : DEFAULT_PROPERTIES;
}

let effectivePropertyIndex: {
  source: Record<string, PropertyDefinition> | null | undefined;
  index: ReadonlyMap<string, PropertyDefinition>;
} | null = null;

/**
 * The effective properties (Tasty's defaults and `configure({ properties })`)
 * keyed by the custom property each one registers — see
 * `indexPropertiesByName()`. Rebuilt only when `configure({ properties })`
 * replaces the set.
 */
export function getEffectivePropertiesByName(): ReadonlyMap<
  string,
  PropertyDefinition
> {
  const source =
    globalProperties ??
    getFromGlobalThis<Record<string, PropertyDefinition>>(GTKEY_PROPERTIES);

  if (effectivePropertyIndex && effectivePropertyIndex.source === source) {
    return effectivePropertyIndex.index;
  }

  const index = indexPropertiesByName(getEffectiveProperties());
  effectivePropertyIndex = { source, index };
  return index;
}

/**
 * The property that a token registers, for a definition from outside the
 * configuration: a style or a style function. The definition of `configure()`,
 * or of Tasty itself, wins over it, so that the order of the renders can't
 * change a property that the whole app shares.
 */
export function resolveProperty(
  token: string,
  definition: PropertyDefinition,
): EffectiveDefinition | null {
  const property = getEffectiveDefinition(token, definition);
  const configured =
    property && getEffectivePropertiesByName().get(property.cssName);
  if (!configured) return property;

  checkInDevBuild(() => {
    if (
      formatPropertyDeclarations(property.definition) !==
      formatPropertyDeclarations(configured)
    ) {
      warnNameConflict(`@property ${property.cssName}`, 'configured');
    }
  });

  return { cssName: property.cssName, definition: configured };
}

/**
 * Defines the properties whose types the values in `rules` show, one element at
 * a time. A name that keyframes or a style set can have a configured definition,
 * which wins over the type.
 *
 * @param getType - What the page has for a property, as in `hasPropertyType()`
 */
export function inferProperties(
  rules: readonly InferenceRule[],
  graph: PropertyGraph,
  getType: (cssName: string) => string | undefined,
  define: (
    cssName: string,
    definition: PropertyDefinition,
    isInferred: boolean,
  ) => void,
): void {
  const configured = getEffectivePropertiesByName();
  const types = inferPropertyTypes(
    rules,
    graph,
    (name) => configured.has(name) || getType(name) === 'definition',
  );

  for (const [name, type] of types) {
    if (hasPropertyType(getType(name), type.syntax!)) continue;
    const definition = configured.get(name);
    define(name, definition ?? type, !definition);
  }
}

export function getGlobalFontFaces(): Record<string, FontFaceInput> | null {
  return (
    globalFontFace ??
    getFromGlobalThis<Record<string, FontFaceInput>>(GTKEY_FONT_FACE) ??
    null
  );
}

export function getGlobalCounterStyles(): Record<
  string,
  CounterStyleDescriptors
> | null {
  return (
    globalCounterStyle ??
    getFromGlobalThis<Record<string, CounterStyleDescriptors>>(
      GTKEY_COUNTER_STYLE,
    ) ??
    null
  );
}

export function getGlobalFunctions(): Record<
  string,
  FunctionDefinition
> | null {
  return (
    globalFunction ??
    getFromGlobalThis<Record<string, FunctionDefinition>>(GTKEY_FUNCTION) ??
    null
  );
}

/** The configuration that is written as rules, properties aside. */
export function getStyleConfiguration(): StyleConfiguration {
  return {
    tokens: getGlobalConfigTokens() ?? {},
    globalStyles: getGlobalStyles() ?? {},
    keyframes: getGlobalKeyframes(),
    atRules: {
      '@font-face': getGlobalFontFaces() ?? undefined,
      '@counter-style': getGlobalCounterStyles() ?? undefined,
      '@function': getGlobalFunctions() ?? undefined,
    },
  };
}

export function getGlobalConfigTokens(): ConfigTokens | null {
  return (
    globalConfigTokens ?? getFromGlobalThis<ConfigTokens>(GTKEY_TOKENS) ?? null
  );
}

export function getGlobalStyles(): Record<string, Styles> | null {
  return (
    globalStyles ??
    getFromGlobalThis<Record<string, Styles>>(GTKEY_GLOBAL_STYLES) ??
    null
  );
}

/**
 * Get global keyframes configuration.
 * Returns null if no keyframes configured (fast path for zero-overhead).
 */
export function getGlobalKeyframes(): Record<string, KeyframesSteps> | null {
  return (
    globalKeyframes ??
    getFromGlobalThis<Record<string, KeyframesSteps>>(GTKEY_KEYFRAMES) ??
    null
  );
}

export function mergeGlobalProperties(
  properties: Record<string, PropertyDefinition>,
): void {
  globalProperties = {
    ...(globalProperties ?? getFromGlobalThis(GTKEY_PROPERTIES) ?? {}),
    ...properties,
  };
  setOnGlobalThis(GTKEY_PROPERTIES, globalProperties);
}

export function mergeGlobalFontFaces(
  fontFaces: Record<string, FontFaceInput>,
): void {
  globalFontFace = { ...(getGlobalFontFaces() ?? {}), ...fontFaces };
  setOnGlobalThis(GTKEY_FONT_FACE, globalFontFace);
}

export function mergeGlobalCounterStyles(
  counterStyles: Record<string, CounterStyleDescriptors>,
): void {
  globalCounterStyle = {
    ...(getGlobalCounterStyles() ?? {}),
    ...counterStyles,
  };
  setOnGlobalThis(GTKEY_COUNTER_STYLE, globalCounterStyle);
}

export function mergeGlobalFunctions(
  functions: Record<string, FunctionDefinition>,
): void {
  globalFunction = { ...(getGlobalFunctions() ?? {}), ...functions };
  setOnGlobalThis(GTKEY_FUNCTION, globalFunction);
}

export function mergeGlobalConfigTokens(styles: ConfigTokens): void {
  globalConfigTokens = globalConfigTokens
    ? { ...globalConfigTokens, ...styles }
    : styles;
  setOnGlobalThis(GTKEY_TOKENS, globalConfigTokens);
}

export function mergeGlobalStyles(styles: Record<string, Styles>): void {
  if (globalStyles) {
    for (const [selector, selectorStyles] of Object.entries(styles)) {
      globalStyles[selector] = globalStyles[selector]
        ? { ...globalStyles[selector], ...selectorStyles }
        : selectorStyles;
    }
  } else {
    globalStyles = { ...styles };
  }
  setOnGlobalThis(GTKEY_GLOBAL_STYLES, globalStyles);
}

export function mergeGlobalKeyframes(
  keyframes: Record<string, KeyframesSteps>,
): void {
  globalKeyframes = { ...(getGlobalKeyframes() ?? {}), ...keyframes };
  setOnGlobalThis(GTKEY_KEYFRAMES, globalKeyframes);
}

export function resetConfigResources(): void {
  runtimeConfig = null;
  globalProperties = null;
  globalFontFace = null;
  globalCounterStyle = null;
  globalFunction = null;
  globalConfigTokens = null;
  globalStyles = null;
  globalKeyframes = null;

  const globalState = globalThis as Record<string, unknown>;
  delete globalState[GTKEY_TOKENS];
  delete globalState[GTKEY_FONT_FACE];
  delete globalState[GTKEY_COUNTER_STYLE];
  delete globalState[GTKEY_FUNCTION];
  delete globalState[GTKEY_PROPERTIES];
  delete globalState[GTKEY_GLOBAL_STYLES];
  delete globalState[GTKEY_KEYFRAMES];
  delete globalState[GTKEY_RUNTIME];
}

// Framework-agnostic core
export * from '@tastyle/core';

// React bindings
export { tasty, Element } from './tasty';
// Replaces the `computeStyles()` of core, which has no request cache.
export { computeStyles } from './request-cache';
export {
  useStyles,
  useGlobalStyles,
  useRawCSS,
  useProperty,
  useKeyframes,
  useFontFace,
  useCounterStyle,
  useFunction,
} from './hooks';
export type {
  UseStylesResult,
  UsePropertyOptions,
  UseFunctionOptions,
} from './hooks';

export { TastyBatchProvider } from './batch-provider';
export type { TastyBatchProviderProps } from './batch-provider';

// React-specific utilities
export * from './utils/get-display-name';

// React-specific types
export type {
  TastyProps,
  TastyElementOptions,
  TastyElementProps,
  TastyPolymorphicComponent,
  TastyFunctionComponent,
  TastyComponentPropsWithDefaults,
  TastyExtensionProps,
  ComponentStatics,
  ResolveAsProps,
  AllBasePropsWithMods,
  SubElementDefinition,
  ElementsDefinition,
  SubElementProps,
  WithVariant,
  VariantMap,
  ModPropDef,
  ModPropsInput,
  ResolveModProps,
  ResolveModPropDef,
  TokenPropsInput,
  ResolveTokenProps,
} from './tasty';
export type {
  AllBaseProps,
  BaseProps,
  BasePropsWithoutChildren,
} from './base-props';

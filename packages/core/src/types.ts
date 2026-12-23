import type {
  BASE_STYLES,
  BLOCK_INNER_STYLES,
  BLOCK_OUTER_STYLES,
  BLOCK_STYLES,
  COLOR_STYLES,
  CONTAINER_STYLES,
  DIMENSION_STYLES,
  FLOW_STYLES,
  INNER_STYLES,
  OUTER_STYLES,
  POSITION_STYLES,
  TEXT_STYLES,
} from './styles/list';
import type { Styles, StylesInterface } from './styles/types';
import type { StylePropValue } from './utils/styles';

/**
 * Extensible interface for theme names.
 * Augment this interface to register project-specific theme names for autocomplete.
 *
 * @example
 * ```typescript
 * declare module '@tastyle/react' {
 *   interface TastyThemeNames {
 *     danger: true;
 *     success: true;
 *   }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TastyThemeNames {}

/**
 * Extensible interface for custom props added via `configure({ propHandlers })`.
 * Augment it to type those props on every tasty component.
 *
 * @example
 * ```typescript
 * declare module '@tastyle/react' {
 *   interface TastyCustomProps {
 *     glaze: 'soft' | 'strong' | { tone: string; intensity?: number };
 *   }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TastyCustomProps {}

/**
 * Extensible interface for style names promoted via
 * `configure({ baseStyleProps })`. Set each name to `true`; the prop is then typed
 * exactly like the style it names.
 *
 * @example
 * ```typescript
 * declare module '@tastyle/react' {
 *   interface TastyBaseStylePropNames {
 *     radius: true;
 *     shadow: true;
 *   }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TastyBaseStylePropNames {}

/**
 * Props contributed by `configure({ baseStyleProps })`, each typed like the style
 * it names. Intersecting with `keyof StylesInterface` makes a name that isn't a
 * real style inert rather than `never`-typed.
 */
export type ExtraBaseStyleProps = {
  [
    key in keyof TastyBaseStylePropNames & keyof StylesInterface
  ]?: StylePropValue<StylesInterface[key]>;
};

/** Allowed mod value types */
export type ModValue = boolean | string | number | undefined | null;

/**
 * Type for element modifiers (mods prop).
 * Can be used as a generic to define known modifiers with autocomplete:
 * @example
 * type ButtonMods = Mods<{
 *   loading?: boolean;
 *   selected?: boolean;
 * }>;
 */
export type Mods<
  T extends Record<string, ModValue> = Record<string, ModValue>,
> = T & Record<string, ModValue>;

/**
 * Token value: string or number (processed), boolean for special handling, undefined/null (skipped).
 * For color tokens (#name), boolean `true` is converted to `transparent`.
 * For non-color tokens ($name), boolean `true` results in an empty string value.
 * Boolean `false` results in no CSS output (token is skipped).
 */
export type TokenValue = string | number | boolean | undefined | null;

/**
 * Tokens definition for inline CSS custom properties.
 * - `$name` keys become `--name` CSS properties
 * - `#name` keys become `--name-color` CSS properties
 */
export type Tokens = Record<`$${string}` | `#${string}`, TokenValue>;

export type BaseStyleProps = Pick<Styles, (typeof BASE_STYLES)[number]>;
export type PositionStyleProps = Pick<Styles, (typeof POSITION_STYLES)[number]>;
export type BlockStyleProps = Pick<Styles, (typeof BLOCK_STYLES)[number]>;
export type BlockInnerStyleProps = Pick<
  Styles,
  (typeof BLOCK_INNER_STYLES)[number]
>;
export type BlockOuterStyleProps = Pick<
  Styles,
  (typeof BLOCK_OUTER_STYLES)[number]
>;
export type ColorStyleProps = Pick<Styles, (typeof COLOR_STYLES)[number]>;
export type TextStyleProps = Pick<Styles, (typeof TEXT_STYLES)[number]>;
export type DimensionStyleProps = Pick<
  Styles,
  (typeof DIMENSION_STYLES)[number]
>;
export type FlowStyleProps = Pick<Styles, (typeof FLOW_STYLES)[number]>;
export type ContainerStyleProps = Pick<
  Styles,
  (typeof CONTAINER_STYLES)[number]
>;
export type OuterStyleProps = Pick<Styles, (typeof OUTER_STYLES)[number]>;
export type InnerStyleProps = Pick<Styles, (typeof INNER_STYLES)[number]>;

export interface ShortGridStyles {
  template?: Styles['gridTemplate'];
  columns?: Styles['gridColumns'];
  rows?: Styles['gridRows'];
  areas?: Styles['gridAreas'];
}

export type TagName = keyof HTMLElementTagNameMap;

// =============================================================================
// Tasty Extension Configuration Types
// =============================================================================

/**
 * Configuration type for tasty.config.ts files.
 * Used by the Tasty VSCode extension for validation and autocomplete.
 *
 * @example
 * ```typescript
 * import type { TastyExtensionConfig } from '@tastyle/react';
 *
 * const config: TastyExtensionConfig = {
 *   tokens: ['#primary', '#danger', '$spacing'],
 *   units: ['x', 'r', 'bw'],
 *   states: ['@mobile', '@tablet', '@dark'],
 *   presets: ['h1', 'h2', 't1', 't2'],
 * };
 *
 * export default config;
 * ```
 */
export interface TastyExtensionConfig {
  /**
   * Extend another config file. Path is relative to this config file.
   * The extended config is merged first, then this config's values are added.
   * @example '../tasty.config.ts'
   */
  extends?: string;

  /**
   * The module, or modules, that configure Tasty at runtime: one that calls
   * `configure()` when imported, or one that default-exports a `configure()`
   * object. A file path relative to this config file, or a path inside a
   * package. The `tastyle` commands (`npx tastyle config`, `styles`,
   * `config-sync`), which the harness tools for AI agents run, load it to read
   * the real config; the lists in this file stay what lint checks.
   * @example './src/tasty-setup.ts'
   */
  setup?: string | string[];

  /**
   * Valid token names for validation and autocomplete.
   * Use # prefix for colors, $ prefix for custom properties.
   * Set to `false` to disable token validation (overrides parent).
   * @example ['#primary', '#danger', '$spacing', '$gap']
   */
  tokens?: false | string[];

  /**
   * Valid custom unit names.
   * Set to `false` to disable unit validation (overrides parent).
   * @example ['x', 'r', 'bw', 'cols']
   */
  units?: false | string[];

  /**
   * Valid custom function names.
   * Set to `false` to disable function validation (overrides parent).
   * @example ['clamp', 'double']
   */
  functions?: false | string[];

  /**
   * State alias names for autocomplete.
   * Must start with @ prefix.
   * @example ['@mobile', '@tablet', '@dark']
   */
  states?: string[];

  /**
   * Valid preset names for the `preset` style property.
   * Tasty has no built-in presets - they are project-specific.
   * @example ['h1', 'h2', 'h3', 't1', 't2', 't3', 'tag']
   */
  presets?: string[];

  /**
   * Custom style property names added via configure({ handlers }).
   * Suppresses "unknown property" warnings for these names.
   * @example ['myGradient', 'customLayout', 'brandBorder']
   */
  styles?: string[];

  /**
   * Descriptions for presets, shown on hover in the extension.
   * Maps preset names to human-readable descriptions.
   * @example { h1: 'Heading 1 (36px/44px, semibold)', t1: 'Text large (18px/24px)' }
   */
  presetDescriptions?: Record<string, string>;

  /**
   * Descriptions for state aliases, shown on hover in the extension.
   * Maps state names to human-readable descriptions.
   * @example { '@mobile': 'Mobile viewport (width < 768px)' }
   */
  stateDescriptions?: Record<string, string>;
}

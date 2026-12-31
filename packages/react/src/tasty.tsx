import type {
  AllHTMLAttributes,
  ComponentType,
  ElementType,
  FunctionComponent,
  JSX,
  ReactNode,
  RefAttributes,
} from 'react';
import { createElement } from 'react';
import type {
  BaseStyleProps,
  ExtraBaseStyleProps,
  Mods,
  ModValue,
  Styles,
  StylesInterface,
  StyleValue,
  StyleValueStateMap,
  TastyCustomProps,
  Tokens,
  TokenValue,
} from '@tastyle/core';
import {
  createElementResolver,
  createExtensionResolver,
  createSubElementResolver,
  isDevEnv,
} from '@tastyle/core/internal/runtime';
import type { ComponentOptions, Props } from '@tastyle/core/internal/runtime';

import type { AllBaseProps, BaseProps } from './base-props';
import { createStyledElement } from './inline-styles';
import { requestScope } from './request-scope';
import { getDisplayName } from './utils/get-display-name';
import { isValidElementType } from './utils/is-valid-element-type';

/**
 * Name a component. React's messages and DevTools read `displayName`, and stack
 * traces the name of the function. Setting that one makes every read of the
 * function slower, and React reads it at each mount, so only development does.
 *
 * The functions themselves need a name with a capital letter: to Fast Refresh,
 * a function with another name is no component.
 */
function nameComponent(Component: TastyFunctionComponent<never>, name: string) {
  Component.displayName = name;
  if (isDevEnv()) Object.defineProperty(Component, 'name', { value: name });
}

/** Creates the component of one of the `elements`, such as `Card.Title`. */
function createSubElement<Tag extends keyof JSX.IntrinsicElements>(
  elementName: string,
  definition: SubElementDefinition<Tag>,
) {
  const resolve = createSubElementResolver(elementName, definition);

  function SubElement(props: SubElementProps<Tag>) {
    const { type, props: elementProps } = resolve(props);
    return createElement(type as ElementType, elementProps);
  }

  nameComponent(SubElement, `SubElement(${elementName})`);

  return SubElement;
}

/** Add the sub-element components that an `elements` option declares. */
function defineSubElements(
  Component: object,
  elements: ElementsDefinition,
): void {
  for (const [name, definition] of Object.entries(elements)) {
    defineStatic(
      Component,
      name,
      createSubElement(
        name,
        definition as SubElementDefinition<keyof JSX.IntrinsicElements>,
      ),
    );
  }
}

/**
 * Add a static to a component. An assignment to `name` or `length` would throw:
 * a function has its own, which are read-only.
 */
function defineStatic(Component: object, key: string, value: unknown): void {
  Object.defineProperty(Component, key, {
    value,
    configurable: true,
    enumerable: true,
    writable: true,
  });
}

/** Statics React itself reads; never copied from a base onto its extension. */
const REACT_STATICS = new Set([
  '$$typeof',
  'render',
  'type',
  'compare',
  'displayName',
  'defaultProps',
  'propTypes',
  'contextType',
  'contextTypes',
  'childContextTypes',
  'getDerivedStateFromProps',
  'getDerivedStateFromError',
]);

/**
 * Copy the component statics of `source` onto `target`, so an extension keeps
 * its base's sub-elements (`tasty(Card, …).Title`).
 */
function hoistComponentStatics(target: object, source: object): void {
  for (const key of Object.keys(source)) {
    if (REACT_STATICS.has(key)) continue;

    const value = (source as Record<string, unknown>)[key];
    if (typeof value !== 'string' && isValidElementType(value)) {
      defineStatic(target, key, value);
    }
  }
}

type StyleList = readonly (keyof {
  [key in keyof StylesInterface]: StylesInterface[key];
})[];

// ============================================================================
// Mod props types — expose modifier keys as top-level component props
// ============================================================================

/** Type descriptor for a single mod prop: a JS constructor or an enum array. */
export type ModPropDef =
  | BooleanConstructor
  | StringConstructor
  | NumberConstructor
  | readonly string[];

/** Array form: list of mod key names (types default to ModValue). */
type ModPropsList = readonly string[];

/** Object form: map of mod key names to type descriptors. */
type ModPropsMap = Readonly<Record<string, ModPropDef>>;

/** Either array or object form accepted by `modProps` option. */
export type ModPropsInput = ModPropsList | ModPropsMap;

/** Resolve a single ModPropDef to its TypeScript type. */
export type ResolveModPropDef<T> = T extends BooleanConstructor
  ? boolean
  : T extends StringConstructor
    ? string
    : T extends NumberConstructor
      ? number
      : T extends readonly (infer U)[]
        ? U
        : ModValue;

/**
 * Resolve an entire `modProps` definition to the component prop types it adds.
 * The names in a `string[]` are unknown, so any prop can be one of them.
 */
export type ResolveModProps<M extends ModPropsInput> =
  M extends readonly (infer K)[]
    ? Partial<Record<K & string, string extends K ? unknown : ModValue>>
    : M extends Record<string, ModPropDef>
      ? { [key in keyof M & string]?: ResolveModPropDef<M[key]> }
      : // eslint-disable-next-line @typescript-eslint/no-empty-object-type
        {};

// ============================================================================
// Token props types — expose token keys as top-level component props
// ============================================================================

/** A token key with `$` or `#` prefix. */
type TokenPropKey = `$${string}` | `#${string}`;

/** Array form: list of prop names. Names ending in `Color` map to `#` color tokens. */
type TokenPropsList = readonly string[];

/** Object form: prop name -> token key with explicit `$`/`#` prefix. */
type TokenPropsMap = Readonly<Record<string, TokenPropKey>>;

/** Either array or object form accepted by `tokenProps` option. */
export type TokenPropsInput = TokenPropsList | TokenPropsMap;

/**
 * Resolve a `tokenProps` definition to the component prop types it adds. The
 * names in a `string[]` are unknown, so any prop can be one of them.
 */
export type ResolveTokenProps<TP extends TokenPropsInput> =
  TP extends readonly (infer K)[]
    ? Partial<Record<K & string, string extends K ? unknown : TokenValue>>
    : TP extends Record<string, TokenPropKey>
      ? Partial<Record<keyof TP & string, TokenValue>>
      : // eslint-disable-next-line @typescript-eslint/no-empty-object-type
        {};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyProps = Record<string, any>;

type PropsWithStyles = {
  styles?: Styles;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
} & Omit<Record<string, any>, 'styles'>;

export type VariantMap = Record<string, Styles>;

export interface WithVariant<V extends VariantMap> {
  variant?: keyof V;
}

/**
 * `Omit` for each member of a union. A plain `Omit` makes one type of the names
 * that all members share, so `collapsible` of Radix's `Accordion.Root` is lost.
 */
type OmitEach<T, Keys extends PropertyKey> = T extends unknown
  ? Omit<T, Keys>
  : never;

/**
 * `Omit` that finds the names first. TypeScript takes the type of a component
 * apart when it goes through a generic function, as in `[Small, Large].map()`.
 * With a plain `Omit`, it compares each name with the props of every tag then,
 * and stops with an error after 40 seconds.
 *
 * It ends in an `Omit`, which the types of a library can have in them. A `Pick`
 * would list the props of the library there, without the ones that an app adds
 * to `TastyCustomProps`.
 */
type OmitNames<T, Keys extends PropertyKey> = [Keys] extends [
  infer Names extends PropertyKey,
]
  ? Omit<T, Names>
  : never;

/** The names in every member of a union. `keyof` has only the shared ones. */
type KeyOfEach<T> = T extends unknown ? keyof T : never;

// ============================================================================
// Sub-element types for compound components
// ============================================================================

/**
 * Definition for a sub-element. Can be either:
 * - A tag name string (e.g., 'div', 'span')
 * - An object with configuration options
 */
export type SubElementDefinition<
  Tag extends keyof JSX.IntrinsicElements = 'div',
> =
  | Tag
  | {
      as?: Tag;
      qa?: string;
      qaVal?: string | number;
    };

/**
 * Map of sub-element definitions.
 * Keys become the sub-component names (e.g., { Icon: 'span' } -> Component.Icon)
 */
export type ElementsDefinition = Record<
  string,
  SubElementDefinition<keyof JSX.IntrinsicElements>
>;

/**
 * Resolves the tag from a SubElementDefinition
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ResolveElementTag<T extends SubElementDefinition<any>> = T extends string
  ? T
  : T extends { as?: infer Tag }
    ? Tag extends keyof JSX.IntrinsicElements
      ? Tag
      : 'div'
    : 'div';

/**
 * Props for sub-element components.
 * Combines HTML attributes with tasty-specific props (qa, qaVal, mods, tokens, theme, isDisabled, etc.)
 */
export type SubElementProps<Tag extends keyof JSX.IntrinsicElements = 'div'> =
  Omit<
    JSX.IntrinsicElements[Tag],
    'ref' | 'color' | 'content' | 'translate'
  > & {
    qa?: string;
    qaVal?: string | number;
    mods?: Mods;
    tokens?: Tokens;
    /** User-defined theme for the element. Mapped to `data-theme` attribute. */
    theme?: BaseProps['theme'];
    isDisabled?: boolean;
    isHidden?: boolean;
    isChecked?: boolean;
  };

/**
 * A component that `tasty()` creates. React's `FunctionComponent` can also
 * return a promise, so `ElementRef` and `(props: Props) => ReactNode` don't take
 * it. `Omit` drops that signature and keeps the statics: without them
 * `tasty(Card)` takes `Card` for options.
 */
export interface TastyFunctionComponent<P> extends Omit<
  FunctionComponent<P>,
  never
> {
  (props: P): ReactNode;
}

/**
 * Generates the sub-element component types from an ElementsDefinition
 */
// `globalThis.Element` is the DOM type. In the published declarations, `Element`
// alone would refer to the component of that name that this file exports.
type SubElementComponents<E extends ElementsDefinition> = {
  [K in keyof E]: TastyFunctionComponent<
    SubElementProps<ResolveElementTag<E[K]>> &
      RefAttributes<
        ResolveElementTag<E[K]> extends keyof HTMLElementTagNameMap
          ? HTMLElementTagNameMap[ResolveElementTag<E[K]>]
          : globalThis.Element
      >
  >;
};

/**
 * Without `elements`, `E` is `Record<string, never>`. As a map, it would take
 * any name, and `<Card.Titel>` would only fail when it renders.
 */
type OwnSubElements<E extends ElementsDefinition> =
  E extends Record<string, never> ? unknown : SubElementComponents<E>;

/**
 * Base type containing common properties shared between TastyProps and TastyElementOptions.
 * Separated to avoid code duplication while allowing different type constraints.
 */
type TastyBaseProps<
  K extends StyleList,
  V extends VariantMap,
  E extends ElementsDefinition = Record<string, never>,
  M extends ModPropsInput = readonly never[],
  TP extends TokenPropsInput = readonly never[],
> = {
  /** Default styles of the element. */
  styles?: Styles;
  /** The list of styles that can be provided by props */
  styleProps?: K;
  /** Modifier keys exposed as top-level component props (array or typed object form). */
  modProps?: M;
  /** Token keys exposed as top-level component props (array or typed object form). */
  tokenProps?: TP;
  element?: BaseProps['element'];
  variants?: V;
  /** Default tokens for inline CSS custom properties */
  tokens?: Tokens;
  /** Sub-element definitions for compound components */
  elements?: E;
} & Pick<BaseProps, 'qa' | 'qaVal'>;

/**
 * The names the `variant` option of `tasty(Base, options)` accepts: the
 * extension's own variants and the base's, as its `variant` prop does. A
 * union, not an intersection of the two, so an extension can default to a
 * variant only one of them defines.
 */
type ExtensionVariantName<V extends VariantMap, Props> = string extends keyof V
  ? 'variant' extends keyof Props
    ? NonNullable<Props['variant' & keyof Props]>
    : keyof V
  : | keyof V
    | ('variant' extends keyof Props
        ? NonNullable<Props['variant' & keyof Props]>
        : never);

export type TastyProps<
  K extends StyleList,
  V extends VariantMap,
  E extends ElementsDefinition = Record<string, never>,
  DefaultProps = AnyProps,
  M extends ModPropsInput = readonly never[],
  TP extends TokenPropsInput = readonly never[],
> = TastyBaseProps<K, V, E, M, TP> & {
  /** The tag name of the element or a React component. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  as?: string | ComponentType<any>;
  /**
   * The variant applied when the `variant` prop is omitted or names no
   * variant: one of `variants`, or one of the base component's.
   */
  variant?: ExtensionVariantName<V, DefaultProps>;
} & Partial<
    Omit<
      DefaultProps,
      | 'as'
      | 'styles'
      | 'styleProps'
      | 'modProps'
      | 'tokenProps'
      | 'tokens'
      | 'variant'
      | K[number]
      | ListedKeys<M>
      | ListedKeys<TP>
    >
  > &
  // Defaults for the props that this component adds.
  Pick<Styles, K[number]> &
  ResolveModProps<M> &
  ResolveTokenProps<TP> &
  Partial<Record<`data-${string}`, unknown>>;

/**
 * Resolves the props of a polymorphic `as` value (intrinsic tag or component).
 * - For intrinsic tags (`'div'`, `'button'`, ...): returns `JSX.IntrinsicElements[Tag]`.
 * - For React component types: returns the component's own props.
 * - When TypeScript can't tell its props, as for Mantine's generic `Button`:
 *   any props. `Button<'button'>` has the exact ones.
 */
export type ResolveAsProps<AsType extends ElementType> =
  AsType extends keyof JSX.IntrinsicElements
    ? JSX.IntrinsicElements[AsType]
    : AsType extends ComponentType<infer P>
      ? P
      : // eslint-disable-next-line @typescript-eslint/no-explicit-any
        Record<string, any>;

/**
 * The prop names of a polymorphic `as` value, and its props without some names.
 * Only a component keeps the members of a union: with the type of any tag, that
 * takes TypeScript 5 and 6 a second for each component.
 */
type AsPropName<AsType extends ElementType> = [AsType] extends [
  keyof JSX.IntrinsicElements,
]
  ? keyof ResolveAsProps<AsType>
  : KeyOfEach<ResolveAsProps<AsType>>;
type OmitAsProps<AsType extends ElementType, Keys extends PropertyKey> = [
  AsType,
] extends [keyof JSX.IntrinsicElements]
  ? Omit<ResolveAsProps<AsType>, Keys>
  : OmitEach<ResolveAsProps<AsType>, Keys>;

/** The type of one prop of a polymorphic `as` value, if it has that prop. */
type AsProp<
  AsType extends ElementType,
  Name extends string,
> = Name extends keyof ResolveAsProps<AsType>
  ? ResolveAsProps<AsType>[Name]
  : never;

/**
 * TastyElementOptions is used for the element-creation overload of tasty().
 * It includes an `AsType` generic that allows TypeScript to infer the correct
 * element type from the `as` prop — both for intrinsic tags and for React
 * components (so the wrapped component's prop API is preserved).
 *
 * Note: Uses a separate index signature with `unknown` instead of an `any`
 * record to ensure strict type checking for styles.
 */
export type TastyElementOptions<
  K extends StyleList,
  V extends VariantMap,
  E extends ElementsDefinition = Record<string, never>,
  AsType extends ElementType = 'div',
  M extends ModPropsInput = readonly never[],
  TP extends TokenPropsInput = readonly never[],
> = TastyBaseProps<K, V, E, M, TP> &
  WithVariant<V> & {
    /** The tag name of the element or a React component. */
    as?: AsType;
    /** Default mods, merged under the instance's `mods` and mod props */
    mods?: Mods;
    /**
     * Default theme: a default `theme` mod (`data-theme`), for `theme=…`
     * states. The instance's `theme`, `mods` and mod props go on top.
     */
    theme?: BaseProps['theme'];
    /**
     * Default class, joined with the instance's. Meant for a third-party
     * library that targets a class; put Tasty's own CSS in `styles`. A function
     * where the component in `as` takes one.
     */
    className?: string | AsProp<AsType, 'className'>;
    /**
     * Default inline style, merged under the instance's. Meant for a
     * third-party library that needs inline styles; put CSS in `styles`, and
     * dynamic values in `tokens`. A function where the component in `as` takes
     * one.
     */
    style?: BaseProps['style'] | AsProp<AsType, 'style'>;
  } & Record<string, unknown>;

export type AllBasePropsWithMods<
  K extends StyleList,
  M extends ModPropsInput = readonly never[],
  TP extends TokenPropsInput = readonly never[],
> = AllBaseProps & {
  [key in K[number]]?:
    StyleValue<StylesInterface[key]> | StyleValueStateMap<StylesInterface[key]>;
} & BaseStyleProps &
  ExtraBaseStyleProps &
  Partial<TastyCustomProps> &
  ResolveModProps<M> &
  ResolveTokenProps<TP>;

/**
 * Props Tasty types itself rather than taking from the `as` component.
 * Most are consumed; the is* props also reach a component `as` under their
 * own names. Event handlers are resolved from JSX.IntrinsicElements or the
 * component's own props.
 */
type TastySpecificKeys =
  | keyof BaseStyleProps
  | 'as'
  | 'qa'
  | 'qaVal'
  | 'element'
  | 'styles'
  | 'mods'
  | 'isHidden'
  | 'isDisabled'
  | 'isChecked'
  | 'style'
  | 'theme'
  | 'tokens'
  | 'ref';

/**
 * The known prop names in a `modProps` or `tokenProps` definition: the items of a
 * list, or the keys of an object.
 */
type ListedKeys<L extends ModPropsInput | TokenPropsInput> =
  L extends readonly (infer K)[]
    ? string extends K
      ? never
      : K & string
    : keyof L & string;

/** `variant` is a prop of Tasty only with `variants`. */
type VariantKey<V extends VariantMap> = string extends keyof V
  ? never
  : 'variant';

/** The props whose types come from Tasty, not from the `as` props. */
type TastyKeys<
  K extends StyleList,
  V extends VariantMap,
  M extends ModPropsInput,
  TP extends TokenPropsInput,
> =
  | VariantKey<V>
  | TastySpecificKeys
  | keyof TastyCustomProps
  | keyof ExtraBaseStyleProps
  | K[number]
  | ListedKeys<M>
  | ListedKeys<TP>;

/**
 * Props type for tasty elements that combines:
 * - AllBasePropsWithMods for style props with strict tokens type
 * - HTML attributes for flexibility (properly typed based on `as`)
 * - Variant support
 *
 * AllBasePropsWithMods carries generic AllHTMLAttributes which can conflict
 * with element-specific types (e.g. `src` is `string` in AllHTMLAttributes but
 * `string | Blob` in ImgHTMLAttributes, or the custom props on a third-party
 * component like Next.js `Link`). To avoid intersection-narrowing, we Omit
 * element-specific keys from AllBasePropsWithMods (keeping TastySpecificKeys,
 * style props, mod props, and token props) and let the resolved `as` props
 * supply the authoritative attribute types. The `AllHTMLAttributes<HTMLElement>`
 * baseline is preserved so generic HTML attributes still work even when `as`
 * is a component type with a narrower prop API.
 *
 * One `Omit` for the baseline and one for the `as` props: around both at once,
 * TypeScript 5 and 6 compare the props of every tag, for about 10 seconds.
 *
 * The `ref` is in here, because an intersection with this type has no name: the
 * types that a library publishes would list each prop of each component.
 */
export type TastyElementProps<
  K extends StyleList,
  V extends VariantMap,
  AsType extends ElementType = 'div',
  M extends ModPropsInput = readonly never[],
  TP extends TokenPropsInput = readonly never[],
> = OmitNames<
  AllBasePropsWithMods<K>,
  Exclude<AsPropName<AsType>, TastyKeys<K, V, M, TP>> | 'style'
> &
  // A function too, where the component in `as` takes one.
  { style?: BaseProps['style'] | AsProp<AsType, 'style'> } &
  // Not in the `Omit`: a `string[]` gives an index signature, and the names of
  // the other props would be lost in it.
  ResolveModProps<M> &
  ResolveTokenProps<TP> &
  WithVariant<V> &
  OmitNames<
    AllHTMLAttributes<HTMLElement>,
    AsPropName<AsType> | TastyKeys<K, V, M, TP>
  > &
  OmitAsProps<AsType, TastyKeys<K, V, M, TP>> &
  RefAttributes<unknown>;

/** Statics React itself reads, as a type (see `REACT_STATICS`). */
type ReactStaticKey =
  | '$$typeof'
  | 'render'
  | 'type'
  | 'compare'
  | 'displayName'
  | 'defaultProps'
  | 'propTypes'
  | 'contextType'
  | 'contextTypes'
  | 'childContextTypes'
  | 'getDerivedStateFromProps'
  | 'getDerivedStateFromError';

/**
 * The statics of a component that are components themselves — a `tasty()`
 * base's sub-elements (`Card.Title`) — which its extension keeps.
 *
 * `Exclude` also makes it one type for a union: `ComponentType` is one, and from
 * plain `keyof C` each extension of an extension got twice as many members.
 */
export type ComponentStatics<C> = {
  [
    Key in Exclude<keyof C, ReactStaticKey> as C[Key] extends string
      ? never
      : C[Key] extends ElementType
        ? Key
        : never
  ]: C[Key];
};

/** Prop names the extension form's own options claim from the base's props. */
type ExtensionClaimedKeys<
  K extends StyleList,
  V extends VariantMap,
  M extends ModPropsInput,
  TP extends TokenPropsInput,
> = K[number] | ListedKeys<M> | ListedKeys<TP> | VariantKey<V>;

/**
 * Props of a `tasty(Component, options)` extension: the base's props, plus
 * whatever its own `styleProps`, `modProps`, `tokenProps` and `variants` add.
 * Its variants extend the base's: `variant` accepts either set.
 */
export type TastyExtensionProps<
  Props extends PropsWithStyles,
  DefaultProps extends Partial<Props>,
  K extends StyleList = readonly never[],
  V extends VariantMap = VariantMap,
  M extends ModPropsInput = readonly never[],
  TP extends TokenPropsInput = readonly never[],
> = [
  | ExtensionClaimedKeys<K, V, M, TP>
  | keyof ResolveModProps<M>
  | keyof ResolveTokenProps<TP>,
] extends [never]
  ? TastyComponentPropsWithDefaults<Props, DefaultProps>
  : OmitEach<
      TastyComponentPropsWithDefaults<Props, DefaultProps>,
      ExtensionClaimedKeys<K, V, M, TP>
    > &
      // `Pick` stays in the types that a library publishes. A mapped type
      // becomes types of `csstype`, which the library may not be able to import.
      Pick<Styles, K[number]> &
      ResolveModProps<M> &
      ResolveTokenProps<TP> &
      (string extends keyof V
        ? unknown
        : {
            variant?:
              | keyof V
              | ('variant' extends keyof Props
                  ? NonNullable<Props['variant']>
                  : never);
          });

export type TastyComponentPropsWithDefaults<
  Props extends PropsWithStyles,
  DefaultProps extends Partial<Props>,
> = keyof DefaultProps extends never
  ? Props
  : // Defaults for every prop (the extension form's own default) make them all
    // optional. `Partial` keeps the base's props named in declarations, where
    // the mapped type below expands each one and needs every type it uses.
    keyof Props extends keyof DefaultProps
    ? Partial<Props>
    : {
        [key in Extract<keyof Props, keyof DefaultProps>]?: Props[key];
      } & {
        [key in keyof Omit<Props, keyof DefaultProps>]: Props[key];
      };

/**
 * The component type returned by the `tasty(options)` element-factory overload.
 *
 * It's a regular function component whose props are typed from the
 * factory-time `as` value. Polymorphism is at factory time: each call to
 * `tasty({ as: X })` produces a component whose prop API includes `X`'s own
 * props (so `tasty({ as: NextLink })` exposes `href`, `replace`, `prefetch`,
 * etc.) alongside the Tasty-specific props (`mods`, `tokens`, `styleProps`,
 * `modProps`, `tokenProps`).
 *
 * Note: a render-time `<X as={SomeComponent} />` does not re-infer props from
 * `SomeComponent`; create another `tasty({ as: SomeComponent })` for that.
 */
export type TastyPolymorphicComponent<
  DefaultAs extends ElementType,
  K extends StyleList,
  V extends VariantMap,
  M extends ModPropsInput,
  TP extends TokenPropsInput,
> = TastyFunctionComponent<TastyElementProps<K, V, DefaultAs, M, TP>>;

// What an editor suggests in options that don't match yet, such as an empty
// name in `styleProps`: TypeScript takes the first overload for it. A component
// has `call`, as every function does, and goes to the next one.
//
// `const M`: the names in `modProps` would be a `string[]`.
/**
 * Creates a component from styles. An option that `tasty()` doesn't know is a
 * default prop.
 *
 * @example
 * ```tsx
 * const Card = tasty({ as: 'section', styles: { padding: '2x' } });
 * ```
 */
export function tasty<
  K extends StyleList = readonly never[],
  V extends VariantMap = VariantMap,
  E extends ElementsDefinition = Record<string, never>,
  AsType extends ElementType = 'div',
  const M extends ModPropsInput = readonly never[],
  TP extends TokenPropsInput = readonly never[],
>(
  options: TastyElementOptions<K, V, E, AsType, M, TP> & { call?: never },
): TastyPolymorphicComponent<AsType, K, V, M, TP> & OwnSubElements<E>;

/**
 * Extends a component. The `styles` merge over the ones of `Component`.
 *
 * @example
 * ```tsx
 * const WideCard = tasty(Card, { styles: { padding: '2x 4x' } });
 * ```
 */
export function tasty<
  Props extends PropsWithStyles,
  DefaultProps extends Partial<Props> = Partial<Props>,
  K extends StyleList = readonly never[],
  V extends VariantMap = VariantMap,
  // `const`: the base's props in the options type would widen tag names.
  const E extends ElementsDefinition = Record<string, never>,
  const M extends ModPropsInput = readonly never[],
  TP extends TokenPropsInput = readonly never[],
  C extends ComponentType<Props> = ComponentType<Props>,
>(
  Component: C & ComponentType<Props>,
  options?: TastyProps<K, V, E, Props, M, TP>,
): TastyFunctionComponent<
  TastyExtensionProps<Props, DefaultProps, K, V, M, TP>
> &
  ComponentStatics<C> &
  OwnSubElements<E>;

// The same as the first one, because TypeScript 7 reports only the errors of the
// last one that takes as many arguments as the call.
//
// An omitted styleProps list must not infer the entire StyleList constraint:
// that would claim every CSS name, including the `as` component's own props.
/**
 * Creates a component from styles. An option that `tasty()` doesn't know is a
 * default prop.
 *
 * @example
 * ```tsx
 * const Card = tasty({ as: 'section', styles: { padding: '2x' } });
 * ```
 */
export function tasty<
  K extends StyleList = readonly never[],
  V extends VariantMap = VariantMap,
  E extends ElementsDefinition = Record<string, never>,
  AsType extends ElementType = 'div',
  const M extends ModPropsInput = readonly never[],
  TP extends TokenPropsInput = readonly never[],
>(
  options: TastyElementOptions<K, V, E, AsType, M, TP>,
): TastyPolymorphicComponent<AsType, K, V, M, TP> & OwnSubElements<E>;

/* eslint-disable @typescript-eslint/no-explicit-any */
// Implementation
export function tasty(Component: any, options?: any): any {
  return isValidElementType(Component)
    ? tastyWrap(Component as ComponentType<any>, options ?? {})
    : tastyElement(Component);
}

/**
 * The options of each component that `tasty()` made, and of its bases. Another
 * component can have props of its own with the names that they list.
 */
const optionsOf = new WeakMap<object, readonly ComponentOptions[]>();

function tastyWrap(Component: ComponentType<any>, options: ComponentOptions) {
  const bases = optionsOf.get(Component);
  let resolve: ReturnType<typeof createExtensionResolver> | undefined;

  function TastyWrappedComponent(props: Props) {
    // `configure()` can run after the component was created.
    resolve ??= createExtensionResolver(options, bases);
    return createElement(Component, resolve(props));
  }

  if (bases) optionsOf.set(TastyWrappedComponent, [options, ...bases]);

  nameComponent(
    TastyWrappedComponent,
    `TastyWrappedComponent(${getDisplayName(
      Component,
      options.qa ?? getDisplayName(options.as as ElementType),
    )})`,
  );

  // Keep the base's sub-elements, then add (or replace with) this one's own.
  hoistComponentStatics(TastyWrappedComponent, Component);
  if (options.elements) {
    defineSubElements(
      TastyWrappedComponent,
      options.elements as ElementsDefinition,
    );
  }

  return TastyWrappedComponent;
}

function tastyElement(options: ComponentOptions) {
  const resolve = createElementResolver(options, requestScope);

  function TastyComponent(props: Props) {
    const { type, props: elementProps, inlineStyles } = resolve(props);

    if (inlineStyles) {
      // The payload of Server Components has a word for each undefined prop.
      for (const key in elementProps) {
        if (elementProps[key] === undefined) delete elementProps[key];
      }
      return createStyledElement(
        type as ElementType,
        elementProps,
        inlineStyles,
      );
    }

    return createElement(type as ElementType, elementProps);
  }

  optionsOf.set(TastyComponent, [options]);

  nameComponent(
    TastyComponent,
    `TastyComponent(${
      options.qa || getDisplayName((options.as ?? 'div') as ElementType)
    })`,
  );
  if (options.elements) {
    defineSubElements(TastyComponent, options.elements as ElementsDefinition);
  }

  return TastyComponent;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export const Element = /* @__PURE__ */ tasty({});

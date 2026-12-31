import type { Styles } from '../styles/types';
import { mergeStyles } from '../utils/merge-styles';
import {
  createModProps,
  createTokenProps,
  getStylePropNames,
  joinClassName,
  layerMaps,
  layerStyle,
  restoreDefaultProps,
  takeProps,
  withTheme,
} from './props';
import { createVariants, getMergedStyles } from './styles';
import type { MergedStylesCache } from './styles';
import type { ComponentOptions, Props } from './types';

/**
 * Options merged with the instance's values rather than passed on as default
 * props, besides the `*Styles` ones.
 */
const MERGED_OPTIONS = new Set([
  'styles',
  'mods',
  'tokens',
  'className',
  'style',
]);

/**
 * `tasty(Base, { … })` without a framework: from the props of an instance to the
 * props of `Base`, in a new object. A prop that is `undefined` in it is not set.
 * Call it in the first render, because it reads the configuration, and what it
 * returns in each render.
 *
 * `Base` still resolves its own options when it renders. The `styleProps`,
 * `modProps`, `tokenProps` and `variants` of the extension resolve here into the
 * `styles`, `mods` and `tokens` it passes on, and the `variant` it passes on
 * still selects the base's own variants. Other options are default props, with
 * `styles` and `*Styles` merged under instance ones.
 *
 * `bases` are the options of a `Base` that `tasty()` made, and of the bases of
 * that one. A default for a prop that one of them lists, or for a style prop of
 * every component, resolves here too. Leave them out for another `Base`, which
 * can have props of its own with these names.
 */
export function createExtensionResolver(
  options: ComponentOptions,
  bases?: readonly ComponentOptions[],
): (props: Props) => Props {
  const {
    as: typeOption,
    element: elementOption,
    styleProps,
    modProps,
    tokenProps,
    variants,
    variant: variantOption,
    elements: _elements,
    // Not a default prop: all instances would share it.
    ref: _ref,
    ...defaultProps
  } = options;
  // Without `variants`, it can be a default for a mod prop.
  if (!variants && variantOption) defaultProps.variant = variantOption;

  const takeModProps = createModProps(modProps);
  const takeTokenProps = createTokenProps(tokenProps);

  // A default for a mod, token or style prop is a part of the `mods`, `tokens`
  // or `styles`, so everything from an instance goes over it.
  let { mods: defaultMods, tokens: defaultTokens } = defaultProps;
  const takers: ComponentOptions[] = bases
    ? [options, ...bases, { styleProps: getStylePropNames() }]
    : [options];
  for (const taker of takers) {
    defaultMods = layerMaps(
      defaultMods,
      createModProps(taker.modProps)(defaultProps),
    );
    defaultTokens = layerMaps(
      defaultTokens,
      createTokenProps(taker.tokenProps)(defaultProps),
    );
    const defaultStyles = takeProps(defaultProps, taker.styleProps ?? []);
    if (defaultStyles) {
      defaultProps.styles = mergeStyles(
        defaultProps.styles,
        defaultStyles as Styles,
      );
    }
  }

  const defaultVariant = variants
    ? variantOption
    : (defaultProps.variant as string | undefined);
  const getVariantStyles = createVariants(
    defaultProps.styles,
    variants,
    variantOption,
  );

  // The variants that only the extension knows. Without any of its own, `Base`
  // gives `variant` to the component in its `as`.
  const ownVariants =
    (bases?.every((base) => !base.variants) && variants) || {};

  const propsWithStyles = ['styles'];
  // Options passed on as default props. The others merge with the instance's
  // values below.
  const defaultPropKeys: string[] = [];
  for (const prop of Object.keys(defaultProps)) {
    if (prop.endsWith('Styles')) propsWithStyles.push(prop);
    else if (!MERGED_OPTIONS.has(prop)) defaultPropKeys.push(prop);
  }

  const mergedCache: MergedStylesCache = new WeakMap();

  return (props) => {
    const { as, element, ref, ...ownProps } = props as ComponentOptions;

    // These move their props out of `ownProps`.
    const propStyles = styleProps ? takeProps(ownProps, styleProps) : undefined;
    const propMods = takeModProps(ownProps);
    const propTokens = takeTokenProps(ownProps);

    const variant = ownProps.variant ?? defaultVariant;

    // Unchanged instance styles keep the merged object stable across renders,
    // so the base can answer from its class name cache.
    const mergedStyles: Props = {};
    for (const prop of propsWithStyles) {
      const own = ownProps[prop] as Styles | undefined;
      const option =
        prop === 'styles'
          ? getVariantStyles(variant)
          : (defaultProps[prop] as Styles | undefined);

      mergedStyles[prop] =
        own != null && option != null
          ? getMergedStyles(mergedCache, option, own).styles
          : (own ?? option);
    }

    if (propStyles) {
      mergedStyles.styles = mergeStyles(
        mergedStyles.styles as Styles | undefined,
        propStyles as Styles,
      );
    }

    const baseProps: Props = {
      ...defaultProps,
      ...ownProps,
      ...mergedStyles,
      as: as ?? typeOption,
      element: element || elementOption,
    };
    if (ref) baseProps.ref = ref;

    restoreDefaultProps(baseProps, defaultProps, defaultPropKeys);
    if (variant !== undefined) {
      baseProps.variant = variant in ownVariants ? undefined : variant;
    }
    // Like `styles`, the `mods` and `tokens` options merge under the instance's,
    // key by key, and mod and token props go on top.
    if (defaultMods || propMods) {
      baseProps.mods = layerMaps(
        defaultMods,
        // `Base` puts a `theme` under all of the `mods`.
        withTheme(ownProps.mods, ownProps.theme),
        propMods,
      );
    }
    if (defaultTokens || propTokens) {
      baseProps.tokens = layerMaps(defaultTokens, ownProps.tokens, propTokens);
    }
    // A `className` option joins the instance's, a `style` option goes under it.
    baseProps.className = joinClassName(
      defaultProps.className,
      ownProps.className,
    );
    baseProps.style = layerStyle(defaultProps.style, ownProps.style);

    return baseProps;
  };
}

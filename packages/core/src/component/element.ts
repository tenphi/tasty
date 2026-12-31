import { propHandlerRegistry } from '../prop-handlers';
import type { RequestScope } from '../rsc-cache';
import { baseStylePropsRegistry } from '../styles/base-props';
import type { Styles } from '../styles/types';
import { mergeStyles } from '../utils/merge-styles';
import { modAttrs } from '../utils/mod-attrs';
import { processTokens } from '../utils/process-tokens';
import {
  createModProps,
  createTokenProps,
  getStylePropNames,
  handleIsProperties,
  joinClassName,
  joinStyle,
  layerMaps,
  layerStyle,
  restoreDefaultProps,
  takeProps,
  withTheme,
} from './props';
import { createClassNames, createVariants } from './styles';
import type { ComponentOptions, Props, ResolvedElement } from './types';

/**
 * `tasty({ … })` without a framework: from the props of an instance to its
 * element. It runs once for a component. Call what it returns in each render,
 * because it reads the configuration, and gives the CSS to the page or to the
 * request of `scope`.
 */
export function createElementResolver(
  options: ComponentOptions,
  scope: RequestScope,
): (props: Props) => ResolvedElement {
  const {
    as: typeOption = 'div',
    element: elementOption,
    styles: stylesOption,
    styleProps,
    modProps,
    tokenProps,
    variants,
    variant: variantOption,
    tokens: tokensOption,
    mods: modsOption,
    theme: themeOption,
    qa: qaOption,
    qaVal: qaValOption,
    className: classNameOption,
    style: styleOption,
    elements: _elements,
    // Not a default prop: all instances would share it.
    ref: _ref,
    ...optionProps
  } = options;
  // Without `variants`, it is a prop like any other, such as one of `modProps`
  // or of the component in `as`.
  if (!variants && variantOption) optionProps.variant = variantOption;
  // The mods go over these.
  const defaultAttributeKeys = Object.keys(optionProps).filter((name) =>
    name.startsWith('data-'),
  );
  const defaultAttributes = takeProps(optionProps, defaultAttributeKeys) ?? {};

  const takeModProps = createModProps(modProps);
  const takeTokenProps = createTokenProps(tokenProps);
  const getClassNames = createClassNames(scope);

  // A default for a mod prop is one of the `mods` of the options, so everything
  // from an instance goes over it. The same with tokens, and with styles below.
  const defaultMods = withTheme(
    layerMaps(modsOption, takeModProps(optionProps)),
    themeOption,
  );
  const defaultTokens = layerMaps(tokensOption, takeTokenProps(optionProps));

  // `configure()` can run after the component was created, and `resetConfig()`
  // reopens the configuration. So a render sets these, and again when the names
  // that `baseStyleProps` adds change.
  let version = -1;
  let stylePropNames: readonly string[];
  let getVariantStyles: ReturnType<typeof createVariants>;
  let defaultProps: Props;
  let defaultPropKeys: string[];

  return (instanceProps) => {
    if (version !== baseStylePropsRegistry.version) {
      version = baseStylePropsRegistry.version;
      stylePropNames = getStylePropNames(styleProps);
      defaultProps = { ...optionProps };
      const defaultStyles = takeProps(defaultProps, stylePropNames) as
        Styles | undefined;
      defaultPropKeys = Object.keys(defaultProps);
      getVariantStyles = createVariants(
        defaultStyles ? mergeStyles(stylesOption, defaultStyles) : stylesOption,
        variants,
        variantOption,
      );
    }

    // First of all, because a prop handler can take a default too.
    let incomingProps = instanceProps;
    if (defaultPropKeys.length > 0) {
      incomingProps = { ...defaultProps, ...instanceProps };
      restoreDefaultProps(incomingProps, defaultProps, defaultPropKeys);
    }

    // Global props middleware (`configure({ propHandlers })`). Runs before any
    // destructuring so a handler can rewrite every tasty prop — `styles`, `mods`,
    // `tokens`, `variant`, `as`, `element`, `qa` — and strip its own custom props
    // so they never reach the DOM.
    // Fast path while nothing is registered: one property load and one branch.
    let allProps = incomingProps;
    const applyPropHandlers = propHandlerRegistry.apply;
    if (applyPropHandlers) {
      allProps = applyPropHandlers(incomingProps);
      // A handler that builds new props can forget the ref, and then it would
      // stay empty without a word.
      if ('ref' in incomingProps && !('ref' in allProps)) {
        allProps = { ...allProps, ref: incomingProps.ref };
      }
    }

    const {
      as,
      styles,
      variant,
      mods,
      element,
      qa,
      qaVal,
      className,
      tokens,
      style,
      theme,
      // By name: among the other props it is copied twice, and a mount with a
      // ref is measurably slower.
      ref,
      ...otherProps
    } = allProps as ComponentOptions;

    const passesVariant = !variants && variant !== undefined;
    if (passesVariant) otherProps.variant = variant;

    // These move their props out of `otherProps`. The style props come last,
    // because a component can list a name of theirs, such as `hide`, as a mod.
    const propMods = takeModProps(otherProps);
    const propTokens = takeTokenProps(otherProps);
    const propStyles = takeProps(otherProps, stylePropNames) as
      Styles | undefined;

    const { className: ownClassName, inlineStyles } = getClassNames(
      getVariantStyles(variant),
      styles,
      propStyles,
    );

    // The order is the same for all: the option, the instance, then mod or
    // token props. An inline style goes over the tokens.
    //
    // No function is called inside the object below. A render is measurably
    // slower then (`pnpm bench:overhead`).
    const dataAttributes = modAttrs(
      layerMaps(defaultMods, withTheme(mods, theme), propMods),
    );
    const inlineStyle = joinStyle(
      processTokens(layerMaps(defaultTokens, tokens, propTokens)),
      layerStyle(styleOption, style),
    );
    const allClassNames = joinClassName(
      joinClassName(classNameOption, className),
      ownClassName,
    );

    const props: Props = {
      'data-element': element || elementOption,
      'data-qa': qa || qaOption,
      'data-qaval': qaVal === 0 ? qaVal : qaVal || qaValOption,
      ...defaultAttributes,
      ...dataAttributes,
      ...otherProps,
      className: allClassNames,
      style: inlineStyle,
    };
    if (ref) props.ref = ref;

    restoreDefaultProps(props, defaultAttributes, defaultAttributeKeys);

    const type = as ?? typeOption;
    const isComponent = typeof type !== 'string';
    handleIsProperties(props, isComponent);
    // Only a custom element can have this attribute.
    if (passesVariant && !isComponent && !type.includes('-')) {
      delete props.variant;
    }

    return { type, props, inlineStyles };
  };
}
